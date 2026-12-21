"""Publish confirmed, persistent events and project notifications idempotently."""
import datetime
import json
import os
import time
import pika
import psycopg

def select_org(db, org):
    db.execute("select set_config('aegis.org',%s,true)", (str(org),))

def queues(ch,org):
    name='aegis.events.'+str(org)
    dead=name+'.dead'
    ch.queue_declare(dead,durable=True)
    ch.queue_declare(name,durable=True,arguments={'x-dead-letter-exchange':'','x-dead-letter-routing-key':dead})
    return name

def publish(db,ch,org,name):
    with db.transaction():
        select_org(db,org)
        events=db.execute("""SELECT id,topic,subject,created_at,attempts,coalesce(correlation_id::text,subject) FROM outbox
            WHERE NOT delivered AND NOT dead AND available_at<=now() ORDER BY created_at
            LIMIT 16 FOR UPDATE SKIP LOCKED""").fetchall()
        for identifier,topic,subject,at,attempts,correlation in events:
            payload={'event_id':str(identifier),'tenant_id':str(org),'version':1,'timestamp':at.isoformat(),
                     'correlation_id':correlation,'type':topic,'payload':{'subject':subject}}
            try:
                ch.basic_publish('',name,json.dumps(payload).encode(),mandatory=True,
                    properties=pika.BasicProperties(delivery_mode=2,content_type='application/json',message_id=str(identifier)))
            except Exception:
                db.execute("""UPDATE outbox SET attempts=attempts+1,dead=attempts>=7,
                    available_at=now()+make_interval(secs=>%s) WHERE id=%s""",(min(60,2**attempts),identifier))
                break
            db.execute('UPDATE outbox SET delivered=true WHERE id=%s',(identifier,))

def consume(db,ch,org,name):
    for _ in range(32):
        delivery,_,body=ch.basic_get(name)
        if delivery is None:break
        try:
            event=json.loads(body)
            if event['tenant_id']!=str(org) or event['version']!=1:raise ValueError()
            with db.transaction():
                select_org(db,org)
                stored=db.execute('SELECT topic,subject,coalesce(correlation_id::text,subject) FROM outbox WHERE id=%s',(event['event_id'],)).fetchone()
                if stored!=(event['type'],event['payload']['subject'],event['correlation_id']):raise ValueError()
                if stored[0] in ('execution.stopped','policy.action.denied','report.published','security.alert.received','mission.completed','remediation.assigned','remediation.overdue','incident.assigned','monitoring.interval_missed','risk.review_due','ownership.requested'):
                    db.execute('INSERT INTO notification(id,org,action,subject) VALUES(%s,%s,%s,%s) ON CONFLICT DO NOTHING',
                              (event['event_id'],org,*stored[:2]))
        except (KeyError,ValueError,TypeError,psycopg.DataError):
            ch.basic_nack(delivery.delivery_tag,requeue=False)
            continue
        ch.basic_ack(delivery.delivery_tag)

def loop():
    with psycopg.connect(os.environ['DATABASE_URL'],autocommit=True) as db:
        conn=pika.BlockingConnection(pika.URLParameters(os.environ['AMQP_URL']))
        try:
            ch=conn.channel()
            ch.confirm_delivery()
            while True:
                for (org,) in db.execute('SELECT id FROM organization'):
                    name=queues(ch,org)
                    publish(db,ch,org,name)
                    consume(db,ch,org,name)
                conn.sleep(1)
        finally:
            if conn.is_open:conn.close()

if __name__=='__main__':
    while True:
        try:loop()
        except (pika.exceptions.AMQPError,psycopg.Error,OSError):
            print('Event relay reconnecting',flush=True)
            time.sleep(3)
