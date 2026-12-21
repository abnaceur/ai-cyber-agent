package aegis.execution
import rego.v1

default allow := false

allow if {
    input.capability == "snapshot.review"
    input.environment == "isolated"
    input.tenant != ""
    input.tenant == input.asset_tenant
    input.tenant == input.engagement_tenant
    input.asset == input.authorized_asset
    input.asset_verified == true
    input.revoked == false
    input.approved == true
    approval_separated
    input.agent_enabled == true
    "snapshot.review" in input.agent_capabilities
    input.stopped == false
    input.classification in {"internal", "confidential", "restricted"}
    input.not_before_ms <= time.now_ns() / 1000000
    input.deadline_ms > time.now_ns() / 1000000
    input.state in {"QUEUED", "RUNNING"}
    input.budget == 1
}

allow if {
    input.capability == "evidence.review"
    input.environment == "local-inference"
    input.state == "COMPLETED"
    input.tenant != ""
    input.tenant == input.asset_tenant
    input.tenant == input.engagement_tenant
    input.asset == input.authorized_asset
    input.asset_verified == true
    input.revoked == false
    input.approved == true
    approval_separated
    input.not_before_ms <= time.now_ns() / 1000000
    input.agent_enabled == true
    input.stopped == false
    # Restricted evidence may be interpreted only on a local endpoint (see endpoint_permitted).
    input.classification in {"internal", "confidential", "restricted"}
    input.deadline_ms > time.now_ns() / 1000000
    input.budget == 1
    input.reviewer_enabled == true
    "evidence.review" in input.reviewer_capabilities
    input.separate_reviewer == true
    endpoint_permitted
}

# A local endpoint may interpret any classification.
endpoint_permitted if input.local_endpoint == true

# An organization's own signed-in agent account (Codex or Claude Code) is a cloud route: only for reviewers whose
# data policy permits cloud processing, and never for restricted evidence.
endpoint_permitted if {
    input.local_endpoint == false
    input.agent_account == true
    input.reviewer_cloud_permitted == true
    input.classification in {"internal", "confidential"}
}

# An organization may require that the person who requested a mission is not its approver.
approval_separated if input.separation_required == false

approval_separated if {
    input.separation_required == true
    input.requester != ""
    input.approver != ""
    input.requester != input.approver
}
