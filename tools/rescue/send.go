package main

// The one network path of the tool: sign one MsgCall with the seed's own leaf key and broadcast it to
// a gno.land RPC. Used only by the guided "move funds" step, after the person types "send". The Lamport
// proof inside the call is the authority; the secp256k1 signature only pays the fee.
//
// To stay small, the tool does not import the gno VM. msgCall mirrors gno.land/pkg/sdk/vm.MsgCall field
// for field under the same amino name "/vm.m_call", and the transaction is signed over the
// gas_wanted/gas_fee payload that every gno.land chain accepts. TestSendBytesMatchGno pins both against
// bytes produced by gno's own packages.

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"reflect"
	"strconv"
	"strings"
	"time"

	"github.com/gnolang/gno/tm2/pkg/amino"
	_ "github.com/gnolang/gno/gnovm/stdlibs/chain" // registers /tm.Event: a simulation that ran carries events
	abci "github.com/gnolang/gno/tm2/pkg/bft/abci/types"
	"github.com/gnolang/gno/tm2/pkg/crypto"
	"github.com/gnolang/gno/tm2/pkg/crypto/secp256k1"
	"github.com/gnolang/gno/tm2/pkg/std"
)

type msgCall struct {
	Caller     crypto.Address `json:"caller" yaml:"caller"`
	Send       std.Coins      `json:"send" yaml:"send"`
	MaxDeposit std.Coins      `json:"max_deposit" yaml:"max_deposit"`
	PkgPath    string         `json:"pkg_path" yaml:"pkg_path"`
	Func       string         `json:"func" yaml:"func"`
	Args       []string       `json:"args,omitempty" yaml:"args"`
}

var _ = amino.RegisterPackage(amino.NewPackage(reflect.TypeOf(msgCall{}).PkgPath(), "vm", amino.GetCallersDirname()).
	WithDependencies(std.Package).WithTypes(msgCall{}, "m_call"))

func (m msgCall) Route() string                { return "vm" }
func (m msgCall) Type() string                 { return "exec" }
func (m msgCall) ValidateBasic() error         { return nil }
func (m msgCall) GetSignBytes() []byte         { return std.MustSortJSON(amino.MustMarshalJSON(m)) }
func (m msgCall) GetSigners() []crypto.Address { return []crypto.Address{m.Caller} }

// buildSignedCall returns the amino bytes of a signed one-call tx and its hash.
func buildSignedCall(priv [32]byte, chainID string, accNum, seq uint64, pkg, fn string, args []string, gas int64) ([]byte, error) {
	return signedCall(priv, chainID, accNum, seq, pkg, fn, args, gas, feeFor(gas))
}

// signedCall is buildSignedCall with the fee given (like "60010ugnot").
func signedCall(priv [32]byte, chainID string, accNum, seq uint64, pkg, fn string, args []string, gas int64, feeStr string) ([]byte, error) {
	var pk secp256k1.PrivKeySecp256k1
	copy(pk[:], priv[:])
	caller := pk.PubKey().Address()
	fee, err := std.ParseCoin(feeStr)
	if err != nil {
		return nil, err
	}
	tx := std.Tx{Msgs: []std.Msg{msgCall{Caller: caller, PkgPath: pkg, Func: fn, Args: args}}, Fee: std.NewFee(gas, fee)}
	payload, err := tx.GetSignBytesLegacy(chainID, accNum, seq)
	if err != nil {
		return nil, err
	}
	sig, err := pk.Sign(payload)
	if err != nil {
		return nil, err
	}
	tx.Signatures = []std.Signature{{PubKey: pk.PubKey(), Signature: sig}}
	return amino.Marshal(tx)
}

// netChecker is implemented by a chain client that can say which network it is (the node's /status).
type netChecker interface{ network() (string, error) }

// network asks the node which network it belongs to (status.node_info.network).
func (r *rpcClient) network() (string, error) {
	var out struct {
		NodeInfo struct {
			Network string `json:"network"`
		} `json:"node_info"`
	}
	if err := r.call("status", map[string]string{}, &out); err != nil {
		return "", err
	}
	if out.NodeInfo.Network == "" {
		return "", errors.New("the node did not say which network it is")
	}
	return out.NodeInfo.Network, nil
}

type rpcClient struct {
	url string
	hc  *http.Client
}

func newRPC(url string) *rpcClient { return &rpcClient{url: url, hc: &http.Client{Timeout: 90 * time.Second}} }

func (r *rpcClient) call(method string, params any, out any) error {
	body, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
	res, err := r.hc.Post(r.url, "application/json", bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("could not reach %s: %w", r.url, err)
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if err != nil {
		return err
	}
	var env struct {
		Result json.RawMessage `json:"result"`
		Error  *struct {
			Message string `json:"message"`
			Data    string `json:"data"`
		} `json:"error"`
	}
	if err := json.Unmarshal(b, &env); err != nil {
		return fmt.Errorf("unexpected answer from the RPC (%d)", res.StatusCode)
	}
	if env.Error != nil {
		return fmt.Errorf("RPC error: %s %s", env.Error.Message, env.Error.Data)
	}
	return json.Unmarshal(env.Result, out)
}

func (r *rpcClient) query(path string, data []byte) ([]byte, error) {
	var out struct {
		Response struct {
			ResponseBase struct {
				Error json.RawMessage `json:"Error"`
				Data  string          `json:"Data"`
				Log   string          `json:"Log"`
			} `json:"ResponseBase"`
		} `json:"response"`
	}
	if err := r.call("abci_query", map[string]string{"path": path, "data": base64.StdEncoding.EncodeToString(data)}, &out); err != nil {
		return nil, err
	}
	rb := out.Response.ResponseBase
	if len(rb.Error) > 0 && string(rb.Error) != "null" {
		return nil, fmt.Errorf("query %s failed: %s", path, strings.TrimSpace(rb.Log))
	}
	return base64.StdEncoding.DecodeString(rb.Data)
}

type account struct {
	accNum, seq uint64
	ugnot       int64
}

func (r *rpcClient) account(addr string) (account, error) {
	b, err := r.query("auth/accounts/"+addr, nil)
	if err != nil {
		return account{}, err
	}
	if len(b) == 0 || string(b) == "null" {
		return account{}, errors.New("this address has never received GNOT, so it cannot pay the fee yet")
	}
	var a struct {
		BaseAccount struct {
			Coins         string `json:"coins"`
			AccountNumber string `json:"account_number"`
			Sequence      string `json:"sequence"`
		} `json:"BaseAccount"`
	}
	if err := json.Unmarshal(b, &a); err != nil {
		return account{}, err
	}
	n, _ := strconv.ParseUint(a.BaseAccount.AccountNumber, 10, 64)
	s, _ := strconv.ParseUint(a.BaseAccount.Sequence, 10, 64)
	return account{accNum: n, seq: s, ugnot: ugnotIn(a.BaseAccount.Coins)}, nil
}

func ugnotIn(coins string) int64 {
	for _, c := range strings.Split(coins, ",") {
		if v, ok := strings.CutSuffix(strings.TrimSpace(c), "ugnot"); ok {
			n, _ := strconv.ParseInt(v, 10, 64)
			return n
		}
	}
	return 0
}

func (r *rpcClient) qeval(pkg, expr string) (string, error) {
	b, err := r.query("vm/qeval", []byte(pkg+"."+expr))
	return string(b), err
}

// simResult is what the node answers for a simulated transaction: the gas the messages used, and the
// reason the node gives when they would fail (empty when they would run).
type simResult struct {
	gasUsed int64
	refused string
}

// simulate runs a signed transaction through the node's .app/simulate query (it executes the messages
// without committing them). Nothing is broadcast. A message that would fail comes back with refused set.
func (r *rpcClient) simulate(tx []byte) (simResult, error) {
	var out struct {
		Response struct {
			Value string `json:"Value"`
		} `json:"response"`
	}
	if err := r.call("abci_query", map[string]string{"path": ".app/simulate", "data": base64.StdEncoding.EncodeToString(tx)}, &out); err != nil {
		return simResult{}, err
	}
	raw, err := base64.StdEncoding.DecodeString(out.Response.Value)
	if err != nil {
		return simResult{}, errors.New("unexpected simulation answer from the RPC")
	}
	var dt abci.ResponseDeliverTx
	if err := amino.Unmarshal(raw, &dt); err != nil {
		return simResult{}, errors.New("unexpected simulation answer from the RPC: " + err.Error())
	}
	res := simResult{gasUsed: dt.GasUsed}
	if dt.Error != nil {
		res.refused = strings.TrimSpace(dt.Log)
		if res.refused == "" {
			res.refused = dt.Error.Error()
		}
	}
	return res, nil
}

type broadcastResult struct {
	hash   string
	height int64
}

func (r *rpcClient) broadcast(tx []byte) (broadcastResult, error) {
	var out struct {
		CheckTx struct {
			ResponseBase struct {
				Error json.RawMessage `json:"Error"`
				Log   string          `json:"Log"`
			} `json:"ResponseBase"`
		} `json:"check_tx"`
		DeliverTx struct {
			ResponseBase struct {
				Error json.RawMessage `json:"Error"`
				Log   string          `json:"Log"`
			} `json:"ResponseBase"`
		} `json:"deliver_tx"`
		Hash   string `json:"hash"`
		Height string `json:"height"`
	}
	if err := r.call("broadcast_tx_commit", map[string]string{"tx": base64.StdEncoding.EncodeToString(tx)}, &out); err != nil {
		return broadcastResult{}, err
	}
	bad := func(e json.RawMessage) bool { return len(e) > 0 && string(e) != "null" }
	if bad(out.CheckTx.ResponseBase.Error) {
		return broadcastResult{}, fmt.Errorf("the chain refused the transaction: %s", strings.TrimSpace(out.CheckTx.ResponseBase.Log))
	}
	if bad(out.DeliverTx.ResponseBase.Error) {
		return broadcastResult{}, fmt.Errorf("the transaction landed but failed: %s", strings.TrimSpace(out.DeliverTx.ResponseBase.Log))
	}
	h, _ := strconv.ParseInt(out.Height, 10, 64)
	hash := out.Hash
	if b, err := base64.StdEncoding.DecodeString(out.Hash); err == nil {
		hash = hex.EncodeToString(b)
	}
	return broadcastResult{hash: hash, height: h}, nil
}
