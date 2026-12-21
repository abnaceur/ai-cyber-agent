package system.authz
import rego.v1
default allow := false
allow if {
    input.method == "POST"
    input.path in {["v1","data","aegis","execution","allow"], ["v1","data","aegis","laboratory","allow"]}
}
allow if {
    input.method == "GET"
    input.path == ["health"]
}
