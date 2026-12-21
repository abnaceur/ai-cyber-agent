package aegis.execution_test
import rego.v1
import data.aegis.execution.allow

base := {"capability":"snapshot.review","environment":"isolated","tenant":"a","asset_tenant":"a","engagement_tenant":"a","asset":"x","authorized_asset":"x","asset_verified":true,"revoked":false,"approved":true,"agent_enabled":true,"stopped":false,"classification":"internal","state":"RUNNING","deadline_ms":9999999999999,"budget":1,"separation_required":false,"requester":"r","approver":"r","agent_capabilities":["snapshot.review"],"not_before_ms":0}
test_authorized if { allow with input as base }
test_no_bypass if {
    every patch in [{"capability":"unlisted"},{"tenant":"b"},{"authorized_asset":"y"},{"asset_verified":false},{"approved":false},{"stopped":true},{"revoked":true},{"environment":"host"},{"state":"CANCELLED"},{"agent_enabled":false},{"deadline_ms":0},{"budget":2},{"agent_capabilities":["evidence.review"]},{"agent_capabilities":[]},{"not_before_ms":9999999999999},{"classification":"secret"}] {
        modified := object.union(base,patch)
        not allow with input as modified
    }
}
test_incomplete_denied if {not allow with input as {}}
test_local_review if {
    review := object.union(base,{"capability":"evidence.review","state":"COMPLETED","environment":"local-inference","local_endpoint":true,"reviewer_enabled":true,"separate_reviewer":true,"reviewer_capabilities":["evidence.review"]})
    allow with input as review
    remote := object.union(review,{"local_endpoint":false})
    not allow with input as remote
}
test_separation_of_duties if {
    separated := object.union(base,{"separation_required":true,"approver":"q"})
    allow with input as separated
    every patch in [{"approver":"r"},{"approver":""},{"requester":""}] {
        not allow with input as object.union(separated,patch)
    }
    not allow with input as object.remove(base,["separation_required"])
    not allow with input as object.union(base,{"separation_required":"false"})
}
test_review_capability_and_locality if {
    review := object.union(base,{"capability":"evidence.review","state":"COMPLETED","environment":"local-inference","local_endpoint":true,"reviewer_enabled":true,"separate_reviewer":true,"reviewer_capabilities":["evidence.review"],"classification":"restricted"})
    allow with input as review
    not allow with input as object.union(review,{"reviewer_capabilities":["snapshot.review"]})
    not allow with input as object.union(review,{"local_endpoint":false})
    not allow with input as object.remove(review,["reviewer_capabilities"])
}
# F-015/F-016: a signed-in agent account is a cloud route for cloud-permitted reviewers and non-restricted evidence only.
test_agent_account_route if {
    account := object.union(base,{"capability":"evidence.review","state":"COMPLETED","environment":"local-inference","local_endpoint":false,"agent_account":true,"reviewer_cloud_permitted":true,"reviewer_enabled":true,"separate_reviewer":true,"reviewer_capabilities":["evidence.review"]})
    allow with input as account
    allow with input as object.union(account,{"classification":"confidential"})
    every patch in [{"not_before_ms":9999999999999},{"separation_required":true},{"revoked":true},{"deadline_ms":0},{"classification":"restricted"},{"reviewer_cloud_permitted":false},{"agent_account":false},{"agent_account":"true"},{"reviewer_cloud_permitted":"true"},{"separate_reviewer":false},{"stopped":true}] {
        not allow with input as object.union(account,patch)
    }
    not allow with input as object.remove(account,["reviewer_cloud_permitted"])
    not allow with input as object.remove(account,["local_endpoint"])
}
