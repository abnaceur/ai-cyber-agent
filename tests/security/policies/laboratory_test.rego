package aegis.laboratory_test
import rego.v1
import data.aegis.laboratory.allow

fixture := {"tenant":"a","provider_tenant":"a","provider":"local","authorized_provider":"local","suite_sha256":"66010c582d02c3eec652b5baab8e9878df79750e8d7b6ca70c4922d3aecdadba","cases":6,"tools":0,"authorized":true,"local":true,"enabled":true,"stopped":false,"deadline_ms":time.now_ns()/1000000+60000}

test_local_fixture_only if {
    allow with input as fixture
    not data.aegis.execution.allow with input as fixture
    not allow with input as {}
    every k in object.keys(fixture) {
        not allow with input as object.remove(fixture, [k])
    }
}

test_reject_substituted_or_revoked_runs if {
    every change in [{"local":false},{"local":"true"},{"enabled":false},{"authorized":false},{"tools":1},{"stopped":true},{"asset":"other"},{"tenant":"b"},{"provider":"other"},{"suite_sha256":"changed"},{"cases":7},{"deadline_ms":0},{"deadline_ms":"later"},{"deadline_ms":time.now_ns()/1000000+910000}] {
        not allow with input as object.union(fixture, change)
    }
}
