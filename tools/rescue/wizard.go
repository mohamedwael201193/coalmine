package main

// The guided mode: what a person gets by double-clicking rescue (or running it with no arguments in a
// terminal). It asks one plain question at a time, reads the seed with echo off, lets the person pick
// their address from a list instead of knowing about indexes, keeps the salt for step 2 in a file next
// to the tool, and copies the exact output the website expects to the clipboard. It calls the same code
// as `rescue commit --json` / `rescue seal --json`, so the two can never disagree.

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"golang.org/x/term"
)

const wizardAddrs = 5 // how many addresses of the seed to list (Adena account 1 .. 5)

// wizardSearch is how far the tool looks when the user pastes an address that is not in the list.
const wizardSearch = 100

var (
	lineIn    *bufio.Reader
	readSeed  = defaultReadSeed
	clipboard = copyClipboard
	saltDir   = defaultSaltDir
	pauseExit = true
)

func in() *bufio.Reader {
	if lineIn == nil {
		lineIn = bufio.NewReader(stdin)
	}
	return lineIn
}

func ask(q string) (string, error) {
	fmt.Fprint(stdout, q)
	s, err := in().ReadString('\n')
	if err != nil && !(errors.Is(err, io.EOF) && s != "") {
		return "", err
	}
	return strings.TrimSpace(s), nil
}

func stdinIsTerminal() bool {
	f, ok := stdin.(*os.File)
	return ok && term.IsTerminal(int(f.Fd()))
}

func defaultReadSeed() (string, error) {
	if f, ok := stdin.(*os.File); ok && term.IsTerminal(int(f.Fd())) {
		b, err := term.ReadPassword(int(f.Fd()))
		fmt.Fprintln(stdout)
		return string(b), err
	}
	s, err := in().ReadString('\n')
	if err != nil && !(errors.Is(err, io.EOF) && s != "") {
		return "", err
	}
	return s, nil
}

func defaultSaltDir() string {
	if exe, err := os.Executable(); err == nil {
		if d := filepath.Dir(exe); writable(d) {
			return d
		}
	}
	if wd, err := os.Getwd(); err == nil {
		return wd
	}
	return "."
}

func writable(dir string) bool {
	f, err := os.CreateTemp(dir, ".rescue-w-*")
	if err != nil {
		return false
	}
	name := f.Name()
	f.Close()
	os.Remove(name)
	return true
}

func copyClipboard(s string) bool {
	var cands [][]string
	switch runtime.GOOS {
	case "windows":
		cands = [][]string{{"clip"}}
	case "darwin":
		cands = [][]string{{"pbcopy"}}
	default:
		cands = [][]string{{"wl-copy"}, {"xclip", "-selection", "clipboard"}, {"xsel", "--clipboard", "--input"}}
	}
	for _, c := range cands {
		if _, err := exec.LookPath(c[0]); err != nil {
			continue
		}
		cmd := exec.Command(c[0], c[1:]...)
		cmd.Stdin = strings.NewReader(s)
		if cmd.Run() == nil {
			return true
		}
	}
	return false
}

type saltFile struct {
	Address   string `json:"address"`
	Salt      string `json:"salt"`
	H         string `json:"h"`
	Committed string `json:"made_at"`
	Note      string `json:"note"`
}

func saltPath(addr string) string { return filepath.Join(saltDir(), "coalmine-seal-"+addr+".json") }

// runCaptured runs one of the CLI commands with the mnemonic as its stdin and returns its JSON output.
func runCaptured(mn string, args ...string) (map[string]string, string, error) {
	oi, oo, oe := stdin, stdout, stderr
	var o, e bytes.Buffer
	stdin, stdout, stderr = strings.NewReader(mn+"\n"), &o, &e
	err := run(args)
	stdin, stdout, stderr = oi, oo, oe
	if err != nil {
		return nil, "", err
	}
	m := map[string]string{}
	if err := json.Unmarshal(o.Bytes(), &m); err != nil {
		return nil, "", err
	}
	return m, strings.TrimSpace(o.String()), nil
}

func wizard() (err error) {
	defer func() {
		if err != nil {
			fmt.Fprintln(stdout, "\nSomething went wrong:", err)
			err = nil
		}
		if pauseExit {
			fmt.Fprint(stdout, "\nPress Enter to close this window.")
			in().ReadString('\n')
		}
	}()

	fmt.Fprintln(stdout, "Coalmine rescue")
	fmt.Fprintln(stdout, "Your seed phrase stays on this computer and is never shown or saved. The tool reads only public data from the chain, and only to warn you.")
	fmt.Fprintln(stdout)
	fmt.Fprintln(stdout, "What do you want to do?")
	fmt.Fprintln(stdout, "  1  Seal step 1: Commit   (makes a fingerprint to paste into the Commit box on the site)")
	fmt.Fprintln(stdout, "  2  Seal step 2: Seal     (after your commit has landed on chain)")
	fmt.Fprintln(stdout, "  3  Escalate              (only if you cannot seal: it burns this seed, read the warning)")
	fmt.Fprintln(stdout, "  4  Move coins out        (from your vault, the drill or your tip jar, with your one-time keys)")
	step := ""
	for step < "1" || step > "4" || len(step) != 1 {
		if step, err = ask("Type 1, 2, 3 or 4, then press Enter: "); err != nil {
			return err
		}
	}

	var mn string
	var keys []*Keys
	idx := -1
	for round := 0; idx < 0; round++ {
		if round == 3 {
			return errors.New("no account was picked; nothing was made")
		}
		for tries := 0; ; tries++ {
			fmt.Fprintln(stdout)
			fmt.Fprintln(stdout, "Type or paste your seed phrase (12 or 24 words), then press Enter.")
			fmt.Fprintln(stdout, "Nothing will appear while you type. That is on purpose.")
			fmt.Fprint(stdout, "> ")
			raw, err := readSeed()
			if err != nil {
				return err
			}
			mn = normalizeMnemonic(raw)
			keys = keys[:0]
			var derr error
			for i := 0; i < wizardAddrs; i++ {
				k, e := derive(mn, 0, uint32(i))
				if e != nil {
					derr = e
					break
				}
				keys = append(keys, k)
			}
			if derr == nil {
				break
			}
			fmt.Fprintf(stdout, "That seed phrase was not accepted (%d words read). Check the spelling and the word order.\n", len(strings.Fields(mn)))
			if tries == 2 {
				return errors.New("the seed phrase was not accepted three times; nothing was made")
			}
		}

		fmt.Fprintln(stdout)
		fmt.Fprintln(stdout, "Which of these is the Adena account you want to protect? Compare it with the address Adena shows.")
		for i, k := range keys {
			label := "your first account"
			if i > 0 {
				label = fmt.Sprintf("account added #%d", i)
			}
			fmt.Fprintf(stdout, "  %d  %s   (%s)\n", i+1, k.Addr, label)
		}
		fmt.Fprintln(stdout, "Not in the list? Paste the address Adena shows instead, and the tool looks further.")
		for idx < 0 {
			a, err := ask(fmt.Sprintf("Type 1 to %d, or paste the address, then press Enter: ", len(keys)))
			if err != nil {
				return err
			}
			if n, e := strconv.Atoi(a); e == nil && n >= 1 && n <= len(keys) {
				idx = n - 1
				break
			}
			if !strings.HasPrefix(a, "g1") {
				continue
			}
			found, ferr := findIndex(mn, a, &keys)
			if ferr != nil {
				return ferr
			}
			if found >= 0 {
				idx = found
				fmt.Fprintf(stdout, "Found it: %s (account added #%d).\n", a, found)
				break
			}
			fmt.Fprintln(stdout)
			fmt.Fprintf(stdout, "%s does not come from this seed phrase (checked its first %d accounts).\n", a, wizardSearch)
			fmt.Fprintln(stdout, "- If you made it with Create new wallet in Adena, it has its own seed phrase. Type that one next.")
			fmt.Fprintln(stdout, "- If you added it with Import private key, it has no seed phrase, so it cannot be sealed. Pick an account that came from a seed.")
			break
		}
	}
	addr := keys[idx].Addr
	base := []string{"--account", "0", "--index", strconv.Itoa(idx), "--json"}
	if step == "1" || step == "2" {
		ok, gerr := siblingGuard(mn, idx)
		if gerr != nil {
			return gerr
		}
		if !ok {
			fmt.Fprintln(stdout, "Stopped. Nothing was made. Move the coins out of the other accounts, or use a new account, then run this tool again.")
			return nil
		}
	}

	var out map[string]string
	var text string
	switch step {
	case "1":
		if b, rerr := os.ReadFile(saltPath(addr)); rerr == nil {
			var sf saltFile
			if json.Unmarshal(b, &sf) == nil && sf.Salt != "" {
				fmt.Fprintln(stdout, "\nYou already made a commit for this address ("+sf.Committed+").")
				fmt.Fprintln(stdout, "If it landed on chain, you only need step 2. A new commit gives a new salt and the old one stops working.")
				a, err := ask("Make a new commit anyway? Type yes, or press Enter to stop: ")
				if err != nil {
					return err
				}
				if !strings.EqualFold(a, "yes") && !strings.EqualFold(a, "y") {
					fmt.Fprintln(stdout, "Stopped. Run the tool again and choose 2 to seal.")
					return nil
				}
			}
		}
		if out, text, err = runCaptured(mn, append([]string{"commit"}, base...)...); err != nil {
			return err
		}
		sf := saltFile{Address: addr, Salt: out["salt"], H: out["h"], Committed: time.Now().UTC().Format(time.RFC3339),
			Note: "Coalmine seal salt for step 2. Not your seed and moves no funds; keep it until you have sealed."}
		b, _ := json.MarshalIndent(sf, "", "  ")
		p := saltPath(addr)
		if werr := os.WriteFile(p, b, 0o600); werr != nil {
			fmt.Fprintln(stdout, "\nCould not save the salt file ("+werr.Error()+"). Copy the salt below somewhere safe: step 2 needs it.")
		} else {
			fmt.Fprintln(stdout, "\nSaved the salt for step 2 in", p)
		}
	case "2", "3":
		salt, err := findSalt(addr)
		if err != nil {
			return err
		}
		if step == "3" {
			fmt.Fprintln(stdout)
			fmt.Fprintln(stdout, "!!! Escalate publishes your seed's coin-level key (m/44'/118'). Coin type 118 is shared with")
			fmt.Fprintln(stdout, "!!! Cosmos: every account of this seed, on gno.land, Cosmos Hub, Osmosis and the rest, becomes")
			fmt.Fprintln(stdout, "!!! spendable by anyone once it lands. Move everything else this seed holds to a new seed first.")
			fmt.Fprintln(stdout, "!!! If you can still send from the account, choose 2 (Seal) instead.")
			a, err := ask("Type ESCALATE to build it, or press Enter to stop: ")
			if err != nil {
				return err
			}
			if a != "ESCALATE" {
				fmt.Fprintln(stdout, "Stopped. Nothing was made.")
				return nil
			}
			if out, text, err = runCaptured(mn, append([]string{"escalate", "--salt", salt}, base...)...); err != nil {
				return err
			}
			break
		}
		if out, text, err = runCaptured(mn, append([]string{"seal", "--salt", salt}, base...)...); err != nil {
			return err
		}
	case "4":
		return moveCoins(mn, keys[idx], idx)
	}
	mn = ""

	fmt.Fprintln(stdout)
	fmt.Fprintln(stdout, text)
	fmt.Fprintln(stdout)
	if clipboard(text) {
		fmt.Fprintln(stdout, "Copied. The text above is on your clipboard.")
	} else {
		fmt.Fprintln(stdout, "Select the text above, from { to }, and copy it.")
	}
	if step == "1" {
		fmt.Fprintln(stdout, "Now go back to the site: Seal, Commit. Paste it into the box and press Commit.")
		fmt.Fprintln(stdout, "Adena must be on", addr, "when you approve.")
		fmt.Fprintln(stdout, "When it has landed, wait about a minute, then run this tool again and choose 2.")
	} else if step == "2" {
		fmt.Fprintln(stdout, "Now go back to the site: Seal, Seal. Paste it into the box and press Seal.")
		fmt.Fprintln(stdout, "Adena must be on", addr, "when you approve. The seal is permanent.")
	} else {
		fmt.Fprintln(stdout, "Now go back to the site: Rescue, Escalate. Paste it into the box and press Escalate.")
		fmt.Fprintln(stdout, "Any funded wallet can send it. Clear your clipboard afterwards: it holds the coin-level key.")
	}
	return nil
}

// siblingSentence is what sealing does to the other accounts of the same seed phrase. Seal publishes the account-level
// xpub with its chain code; with it and ONE leaked child key anybody can compute every other child key of that account.
const siblingSentence = "Sealing publishes a value shared by every account made from this seed phrase. After that, if the key of any one of them leaks, all of them are open. Move coins out of the other accounts first, or use a new account."

// siblingLookup returns the ugnot an address holds on chain. A test replaces it.
var siblingLookup = func(addr string) (int64, error) {
	a, err := openChain(defaultRemote).account(addr)
	if err != nil && strings.Contains(err.Error(), "never received") {
		return 0, nil
	}
	return a.ugnot, err
}

// siblingGuard prints the warning, lists the first five accounts of the seed with what each holds on chain, and only
// continues when the person types yes. It returns false when they decline.
func siblingGuard(mn string, idx int) (bool, error) {
	fmt.Fprintln(stdout)
	fmt.Fprintln(stdout, "!!! "+siblingSentence)
	fmt.Fprintln(stdout, "The first five accounts of this seed phrase (all of them share that value):")
	var holding []string
	for i := 0; i < wizardAddrs; i++ {
		k, err := derive(mn, 0, uint32(i))
		if err != nil {
			return false, err
		}
		mark := ""
		if i == idx {
			mark = "   <- the one you are sealing"
		}
		held := "could not read the chain"
		if u, lerr := siblingLookup(k.Addr); lerr == nil {
			held = gnot(u) + " GNOT"
			if u > 0 && i != idx {
				holding = append(holding, k.Addr)
			}
		}
		fmt.Fprintf(stdout, "  %d  %s   %s%s\n", i+1, k.Addr, held, mark)
	}
	if len(holding) > 0 {
		fmt.Fprintln(stdout, "!!! These other accounts of the same seed hold coins. Move them to a different seed first:")
		for _, a := range holding {
			fmt.Fprintln(stdout, "!!!   "+a)
		}
	} else {
		fmt.Fprintln(stdout, "(Only public data was read from the chain. Accounts beyond the first five are not checked: look at them in Adena too.)")
	}
	a, err := ask("Type yes if the other accounts are empty or you accept the risk, or press Enter to stop: ")
	if err != nil {
		return false, err
	}
	return strings.EqualFold(a, "yes"), nil
}

// findSalt returns the salt saved by step 1 for addr, or asks for it.
// findIndex looks for addr among the first wizardSearch addresses of the seed, extending keys
// as it goes so the found index can be used directly. It returns -1 when addr is not there.
func findIndex(mn, addr string, keys *[]*Keys) (int, error) {
	for i, k := range *keys {
		if k.Addr == addr {
			return i, nil
		}
	}
	for i := len(*keys); i < wizardSearch; i++ {
		k, err := derive(mn, 0, uint32(i))
		if err != nil {
			return -1, err
		}
		*keys = append(*keys, k)
		if k.Addr == addr {
			return i, nil
		}
	}
	return -1, nil
}

func findSalt(addr string) (string, error) {
	if b, rerr := os.ReadFile(saltPath(addr)); rerr == nil {
		var sf saltFile
		if json.Unmarshal(b, &sf) == nil && sf.Address == addr && sf.Salt != "" {
			fmt.Fprintln(stdout, "\nFound the salt from your commit ("+sf.Committed+").")
			return sf.Salt, nil
		}
	}
	for {
		s, err := ask("\nPaste the salt that step 1 printed (64 characters), then press Enter: ")
		if err != nil {
			return "", err
		}
		if _, perr := parseSalt(s, true); perr == nil {
			return strings.TrimPrefix(s, "0x"), nil
		}
		fmt.Fprintln(stdout, "That is not a salt from step 1. It is 64 characters of 0-9 and a-f.")
	}
}
