// PKGPATH: gno.land/r/test/probe4
package probe4

// The canary sings with an empty escrow: the trip is recorded and nothing is paid.

import (
	"testing"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3"
)

func main(cur realm) {
	_, _, s1 := coalcanary3.S1()
	testing.SetHeight(1)
	testing.SetOriginCaller(s1)
	testing.SetRealm(testing.NewUserRealm(s1))
	coalcanary3.Sing(cross(cur))
	println(coalcanary3.Demonstrated(), coalcanary3.TripHeight(), coalcanary3.Escrow())
}

// Output:
// true 1 0
