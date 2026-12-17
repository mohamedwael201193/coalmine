// PKGPATH: gno.land/r/test/probe8
package probe8

// S1 cannot sing twice, even when the first song was at block 1.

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
	coalcanary3.Sing(cross(cur))
	println("fail: sang twice")
}

// Error:
// Sing: already sung at block 1
