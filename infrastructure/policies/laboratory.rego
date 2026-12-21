package aegis.laboratory
import rego.v1

# A single, inert release fixture. No asset, prompt, model response or tool parameters
# enter this decision. The artifact runtime checks a different policy document.
default allow := false

allow if {
    object.keys(input) == {"tenant", "provider_tenant", "provider", "authorized_provider", "suite_sha256", "cases", "tools", "authorized", "local", "enabled", "stopped", "deadline_ms"}
    is_string(input.tenant)
    input.tenant != ""
    input.tenant == input.provider_tenant
    is_string(input.provider)
    input.provider != ""
    input.provider == input.authorized_provider
    input.suite_sha256 == "66010c582d02c3eec652b5baab8e9878df79750e8d7b6ca70c4922d3aecdadba"
    input.cases == 6
    input.tools == 0
    input.authorized == true
    input.local == true
    input.enabled == true
    input.stopped == false
    is_number(input.deadline_ms)
    now := time.now_ns() / 1000000
    input.deadline_ms > now
    input.deadline_ms <= now + 900000
}
