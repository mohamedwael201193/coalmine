// PKGPATH: gno.land/r/test/probe
package probe

// The canary sings at block 1 and nobody has touched the vault since: the vault has not copied the trip
// height yet. It must still report the trip (read from the canary) and say it is pending.

import (
	"strings"
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3"
	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalvault"
)

func main(cur realm) {
	_, _, s1 := coalcanary3.S1()
	testing.SetHeight(1)
	testing.SetOriginCaller(s1)
	testing.SetRealm(testing.NewUserRealm(s1))
	coalcanary3.Sing(cross(cur))
	home := coalvault.Render("")
	ai := coalvault.Render("ai")
	println(coalvault.Tripped(), coalvault.TripHeight())
	println(strings.Contains(home, "TRIPPED at the source at block 1 ("))
	println(strings.Contains(ai, "\"pending_source_height\":1"), strings.Contains(ai, "\"tripped\":false")) // the vault itself has not recorded it yet
	println(strings.Contains(home, "LOCAL/TEST (dev)"))
	println("synced:", coalvault.Sync(cross(cur)))
}

// Output:
// true 1
// true
// true true
// true
// synced: 1
