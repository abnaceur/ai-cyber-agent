import hmac
import json
import os
from typing import TypedDict
from urllib.request import Request, urlopen
from fastapi import FastAPI, Header, HTTPException, Request as HttpRequest
from fastapi.responses import JSONResponse
from langgraph.graph import StateGraph, START, END
from pydantic import BaseModel, ConfigDict, StrictBool
from adapters import ADAPTERS, ArtifactError, derive
from controls import evaluate, CONTROLS

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

def authorized(value: str) -> bool:
    return hmac.compare_digest(value.encode(), ("Bearer " + os.environ["RUNTIME_TOKEN"]).encode())

@app.middleware("http")
async def authenticate_before_validation(request: HttpRequest, call_next):
    # Review requests authenticate before the body is parsed, so unauthenticated callers learn nothing about the schema.
    if request.url.path == "/review" and not authorized(request.headers.get("authorization", "")):
        return JSONResponse({"detail": "Worker authentication required"}, status_code=403)
    return await call_next(request)

class Job(BaseModel):
    model_config = ConfigDict(extra="forbid")
    facts: dict
    kind: str
    # Exactly one input: declared boolean settings, or one inert artifact for the kind's fixed adapter.
    settings: dict[str, StrictBool] | None = None
    artifact: str | None = None
    context: dict = {}

class State(TypedDict, total=False):
    kind: str
    settings: dict
    observations: list

def review(state: State):
    return {"observations": evaluate(state["kind"], state["settings"])}

builder = StateGraph(State)
builder.add_node("review", review)
builder.add_edge(START, "review")
builder.add_edge("review", END)
workflow = builder.compile()

@app.get("/ready")
def ready():
    return {"ready": True, "adapter": "snapshot.v1"}

@app.get("/adapters")
def adapters():
    return {"version": "artifact.v1", "kinds": sorted(ADAPTERS)}

@app.get("/catalog")
def catalog():
    return {kind:[r._asdict() for r in rules] for kind,rules in CONTROLS.items()}

@app.post("/review")
def run(job: Job, authorization: str = Header(default="")):
    if not authorized(authorization):
        raise HTTPException(403, "Worker authentication required")
    try:
        request = Request(os.environ["POLICY_URL"], data=json.dumps({"input": job.facts}).encode(),
                          headers={"Content-Type":"application/json"})
        with urlopen(request, timeout=2) as response:
            allowed = json.load(response).get("result") is True
    except Exception:
        raise HTTPException(503, "Policy unavailable")
    if not allowed:
        raise HTTPException(403, "Policy denied")
    if (job.settings is None) == (job.artifact is None) or (job.artifact is not None) != (job.kind in ADAPTERS):
        raise HTTPException(422, "Supply settings for a snapshot type or an artifact for an artifact type")
    try:
        if job.artifact is None:
            return workflow.invoke({"kind":job.kind,"settings":job.settings})["observations"]
        derived = derive(job.kind, job.artifact, job.context)
        observations = workflow.invoke({"kind":job.kind,"settings":derived["settings"]})["observations"]
        return {"observations": observations, "adapter": derived["adapter"], "kind": job.kind, "details": derived["details"]}
    except ArtifactError as error:
        raise HTTPException(422, str(error)) from error
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
