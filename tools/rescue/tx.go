package main

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

const deployer = "g1ae4tram78uupm0zteed05hdq88f49sg52t5a26"

const defaultRemote = "https://rpc.onyx.testnets.gno.land:443"

// network is one gno.land chain the tool can sign for. The realm names and the namespace are the same on both.
type network struct {
	key     string // --net value
	label   string // what the person reads
	chainID string
	remote  string
	window  string // how long a new seal takes to become final (K blocks)
	coins   string // what the coins are
}

var networks = []network{
	{"mainnet", "Mainnet", "gnoland-1", "https://rpc.gno.land:443", "about 24 hours", "real GNOT"},
	{"onyx", "Testnet Onyx", "onyx-1", defaultRemote, "about 3 minutes", "test GNOT with no value"},
}

func netByKey(k string) (network, bool) {
	for _, n := range networks {
		if n.key == strings.ToLower(strings.TrimSpace(k)) {
			return n, true
		}
	}
	return network{}, false
}

func netByChain(id string) (network, bool) {
	for _, n := range networks {
		if n.chainID == id {
			return n, true
		}
	}
	return network{}, false
}

func (n network) String() string { return n.label + " (" + n.chainID + ")" }

func realmPath(owner, realm string) string { return "gno.land/r/" + owner + "/" + realm }

// callTx is gnokey's amino-JSON unsigned std tx for one MsgCall (same shape as
// `gnokey maketx call ... -broadcast=false`).
type callTx struct {
	Msg []callMsg `json:"msg"`
	Fee struct {
		GasWanted string `json:"gas_wanted"`
		GasFee    string `json:"gas_fee"`
	} `json:"fee"`
	Signatures any    `json:"signatures"`
	Memo       string `json:"memo"`
}

type callMsg struct {
	Type       string   `json:"@type"`
	Caller     string   `json:"caller"`
	Send       string   `json:"send"`
	MaxDeposit string   `json:"max_deposit"`
	PkgPath    string   `json:"pkg_path"`
	Func       string   `json:"func"`
	Args       []string `json:"args"`
}

// feeFor is the fee for this gas wanted: 1 ugnot per 1000 gas plus 10, a price both gnoland-1 and onyx-1 accept.
func feeFor(gas int64) string { return strconv.FormatInt(gas/1000+10, 10) + "ugnot" }

func makeCallTx(caller, pkg, fn string, args []string, gas int64) ([]byte, error) {
	var t callTx
	t.Msg = []callMsg{{Type: "/vm.m_call", Caller: caller, PkgPath: pkg, Func: fn, Args: args}}
	t.Fee.GasWanted = strconv.FormatInt(gas, 10)
	t.Fee.GasFee = feeFor(gas)
	return json.Marshal(t)
}

// signHint documents how to sign and broadcast a tx file offline-then-online.
func signHint(file, chainID, remote string) string {
	return fmt.Sprintf(`  gnokey query auth/accounts/<caller>   # note account_number and sequence
  gnokey sign -tx-path %s -chainid %s -account-number <N> -account-sequence <S> -remote %s <key-name>
  gnokey broadcast -remote %s %s`, file, chainID, remote, remote, file)
}
