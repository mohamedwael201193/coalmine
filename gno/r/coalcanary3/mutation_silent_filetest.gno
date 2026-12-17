// PKGPATH: gno.land/r/test/probe5
package probe5

// A canary that has not sung: block height 1 of the chain does not make it "demonstrated", and the JSON says so.

import (
	"strings"

	"gno.land/r/g1ae4tram78uupm0zteed05hdq88f49sg52t5a26/coalcanary3"
)

func main(cur realm) {
	ai := coalcanary3.Render("ai")
	home := coalcanary3.Render("")
	println(strings.Contains(ai, "\"demonstrated\":false"), strings.Contains(ai, "\"trip_height\":0,"), strings.Contains(home, "Silent"), strings.Contains(home, "SUNG"))
	println(coalcanary3.Demonstrated())
}

// Output:
// true true true false
// false
