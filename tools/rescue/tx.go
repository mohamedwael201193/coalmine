package main

import (
	"encoding/json"
	"fmt"
	"strconv"
)

const deployer = "g1ae4tram78uupm0zteed05hdq88f49sg52t5a26"

const defaultRemote = "https://rpc.onyx.testnets.gno.land:443"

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

func feeFor(gas int64) string { return strconv.FormatInt(gas/1000*2+10, 10) + "ugnot" }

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
