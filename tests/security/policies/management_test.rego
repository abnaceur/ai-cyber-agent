package aegis.management_test
import rego.v1
import data.system.authz

test_only_named_decisions_are_available if {
    authz.allow with input as {"method":"POST","path":["v1","data","aegis","execution","allow"]}
    authz.allow with input as {"method":"POST","path":["v1","data","aegis","laboratory","allow"]}
    not authz.allow with input as {"method":"POST","path":["v1","data","aegis","laboratory"]}
    not authz.allow with input as {"method":"GET","path":["v1","data","aegis","laboratory","allow"]}
    not authz.allow with input as {"method":"POST","path":["v1","data","system","authz","allow"]}
}
test_policy_management_is_private if {
    every method in ["GET","PUT","POST","PATCH","DELETE"] {
        not authz.allow with input as {"method": method, "path":["v1","policies","aegis"]}
    }
}
test_health_readable_and_unknown_paths_denied if {
    authz.allow with input as {"method":"GET","path":["health"]}
    not authz.allow with input as {"method":"GET","path":["v1","data"]}
}
