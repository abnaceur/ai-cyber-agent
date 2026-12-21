'use client';
import {useEffect,useRef} from 'react';
import * as echarts from 'echarts/core';
import {BarChart} from 'echarts/charts';
import {GridComponent,TooltipComponent} from 'echarts/components';
import {CanvasRenderer} from 'echarts/renderers';
import {Row} from './client';
echarts.use([BarChart,GridComponent,TooltipComponent,CanvasRenderer]);
export default function Chart({rows,days,theme}:{rows:Row[],days:number,theme:string}){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!ref.current)return;
  const chart=echarts.init(ref.current);
  const dates=Array.from({length:days},(_,i)=>new Date(Date.now()-(days-1-i)*86400000).toISOString().slice(0,10));
  const values=dates.map(d=>rows.find(row=>row.day===d)??{passed:0,gaps:0});
  const cs=getComputedStyle(ref.current);
  chart.setOption({animation:false,grid:{top:10,left:30,right:8,bottom:26},tooltip:{trigger:'axis',renderMode:'richText'},xAxis:{type:'category',data:dates.map(d=>d.slice(5)),axisTick:{show:false},axisLine:{show:false},axisLabel:{color:cs.getPropertyValue('--muted'),fontSize:10,interval:Math.max(0,Math.floor(days/5)-1)}},yAxis:{type:'value',minInterval:1,splitNumber:3,axisLabel:{color:cs.getPropertyValue('--muted'),fontSize:10},splitLine:{lineStyle:{color:cs.getPropertyValue('--line'),type:'dashed'}}},series:[{name:'Passed',type:'bar',stack:'checks',data:values.map(v=>v.passed),barMaxWidth:32,itemStyle:{color:'#31bc9e'}},{name:'Gaps',type:'bar',stack:'checks',data:values.map(v=>v.gaps),itemStyle:{color:'#eda75b',borderRadius:[3,3,0,0]}}]});
  const observer=new ResizeObserver(()=>chart.resize());observer.observe(ref.current);return ()=>{observer.disconnect();chart.dispose()}
 },[rows,days,theme]);
 return <div className="chart" ref={ref} aria-label={'Daily passed controls and gaps for the last '+days+' days'} role="img"/>
}
