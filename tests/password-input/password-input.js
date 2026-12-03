// PasswordInput's Show/Hide control (revealable), checked in a real browser
// over the Chrome DevTools Protocol: run by browser.sh, which serves this
// checkout's Enyo and the test app (app/) and starts a headless Chromium.
//
//   node password-input.js http://127.0.0.1:<devtools port>
//
// Taps are touches (Input.dispatchTouchEvent), as a finger's; the page has
// no zoom, so CSS pixels are what the touches are given.
"use strict";
const {connect} = require("../caret/cdp.js");

const endpoint = process.argv[2] || "http://127.0.0.1:9336";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];

function check(name, ok, detail) {
	results.push({name, ok});
	console.log((ok ? "PASS " : "FAIL ") + name + (ok || detail === undefined ? "" : "  (" + JSON.stringify(detail) + ")"));
}

async function main() {
	const list = await (await fetch(endpoint.replace(/\/$/, "") + "/json/list")).json();
	const page = list.find((t) => t.type === "page" && t.url.includes("password-input"));
	if (!page) throw new Error("no password-input page in " + list.map((t) => t.url).join(", "));
	const cdp = await connect(page.webSocketDebuggerUrl);
	const errors = [];
	// Under the stand-in PalmSystem, Enyo's Tellurium hook asks for a
	// PalmServiceBridge at startup, which a desktop browser does not have.
	cdp.on((m) => {
		if (m.method !== "Runtime.exceptionThrown") return;
		const d = m.params.exceptionDetails, text = d.exception ? d.exception.description : d.text;
		if (!/^ReferenceError: PalmServiceBridge is not defined/.test(text)) errors.push(text);
	});
	await cdp.send("Runtime.enable");
	// A headless window has no focus of its own to give the page, and the
	// browser then blurs and refocuses the field around a touch, now and then.
	await cdp.send("Emulation.setFocusEmulationEnabled", {enabled: true});

	const js = async (expr) => {
		const r = await cdp.send("Runtime.evaluate", {expression: "(function(){" + expr + "})()", returnByValue: true});
		if (r.exceptionDetails) throw new Error(expr + ": " + JSON.stringify(r.exceptionDetails));
		return r.result.value;
	};
	for (let i = 0; i < 50 && !(await js("return !!(window.pwTest && pwTest.hasNode());")); i++) await sleep(100);
	// In the first seconds after the headless browser starts, a focused
	// field (an Enyo one or a bare <input> added to the page alike) is now
	// and then blurred by the browser itself, with no script, DOM change or
	// touch behind it. Start once the page is 4 s old.
	const age = await js("return performance.now();");
	if (age < 4000) await sleep(4000 - age);

	// What the user sees of a field: its <input>'s type and the attributes the
	// keyboard reads, and its Show/Hide control.
	const state = (n) => js(`
		var f = pwTest.$.${n}, i = document.querySelector('[data-pw="${n}"]');
		var b = f.$.revealButton && f.$.revealButton.hasNode();
		var vis = function(e) { return !!e && e.offsetParent !== null && getComputedStyle(e).display != "none"; };
		var r = function(e) { var q = e.getBoundingClientRect(); return {l: q.left, r: q.right, t: q.top, b: q.bottom}; };
		return {type: i.type, value: i.value, revealed: f.getRevealed(),
			autocorrect: i.getAttribute("autocorrect"), spellcheck: i.getAttribute("spellcheck"),
			autocap: i.getAttribute("x-palm-disable-auto-cap"), titlecap: i.getAttribute("x-palm-title-cap"),
			completions: i.getAttribute("x-palm-word-completions"), autocomplete: i.getAttribute("autocomplete"),
			button: vis(b) ? b.textContent : null, focused: document.activeElement === i,
			field: r(f.hasNode()), input: r(i), buttonBox: b ? r(b) : null};`);
	const tap = async (n) => {
		const box = (await state(n)).buttonBox;
		const p = {x: Math.round((box.l + box.r) / 2), y: Math.round((box.t + box.b) / 2)};
		await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [p]});
		await sleep(40);
		await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
		await sleep(250);
	};
	const masked = (s) => s.type === "password" && !s.revealed;
	const smartOff = (s) => s.autocorrect === "off" && s.spellcheck === "false" && s.autocap === "true"
		&& s.titlecap === null && s.completions === "disabled";

	let s = await state("plain");
	check("a field without revealable has no Show/Hide control", s.button === null && masked(s), s);
	await js("pwTest.$.plain.setRevealed(true);");
	s = await state("plain");
	check("a field without revealable cannot be revealed", masked(s), s);

	s = await state("reveal");
	check("revealable: Show inside the field, right of the text, masked", s.button === "Show" && masked(s)
		&& s.buttonBox.l >= s.input.r && s.buttonBox.r <= s.field.r && s.buttonBox.t >= s.field.t && s.buttonBox.b <= s.field.b, s);
	check("masked: no autocorrect, spellcheck, capitals or completions", smartOff(s), s);

	// Type into it, as the keyboard commits text
	await js("var i = document.querySelector('[data-pw=\"reveal\"]'); i.focus();");
	await cdp.send("Input.insertText", {text: "hunter2"});
	await tap("reveal");
	s = await state("reveal");
	check("a tap on Show reveals: type text, caption Hide, text kept", s.type === "text" && s.revealed && s.button === "Hide" && s.value === "hunter2", s);
	check("revealed: still no autocorrect, spellcheck, capitals or completions, and autocomplete off", smartOff(s) && s.autocomplete === "off", s);
	check("the tap leaves the focus in the field", s.focused, s);
	await cdp.send("Input.insertText", {text: "!"});
	s = await state("reveal");
	check("typing goes on into the revealed field", s.value === "hunter2!" && s.type === "text", s);
	await tap("reveal");
	s = await state("reveal");
	check("a tap on Hide masks it again", masked(s) && s.button === "Show" && s.value === "hunter2!" && s.autocomplete === null, s);

	await tap("reveal");
	await js("pwTest.$.reveal.setValue('');");
	s = await state("reveal");
	check("setValue('') masks a revealed field", masked(s) && s.button === "Show", s);

	await tap("reveal");
	await js("pwTest.$.reveal.setValue('other');");
	s = await state("reveal");
	check("setValue to a non-empty value leaves it as it was (revealed)", s.revealed && s.type === "text", s);

	await js("pwTest.$.reveal.hide();");
	await js("pwTest.$.reveal.show();");
	s = await state("reveal");
	check("hiding the field masks it", masked(s) && s.button === "Show", s);

	s = await state("smart");
	check("an app's autocorrect/spellcheck/capitals/completions are overridden", smartOff(s) && masked(s), s);
	await tap("smart");
	s = await state("smart");
	check("...and stay off once revealed", smartOff(s) && s.type === "text", s);
	await js("var f = pwTest.$.smart; f.setAutocorrect(true); f.setSpellcheck(true); f.setAutoCapitalize('title'); f.setAutoWordComplete(true);");
	s = await state("smart");
	check("...and setting them on later, while revealed, is ignored", smartOff(s) && s.type === "text", s);
	await js("pwTest.$.smart.setInputType('email');");
	s = await state("smart");
	check("setInputType does not change a revealed field's type", s.type === "text" && s.revealed, s);
	await js("pwTest.$.smart.setRevealed(false); pwTest.$.smart.setInputType('email');");
	s = await state("smart");
	check("...nor a masked one's", masked(s), s);

	s = await state("converted");
	check("inputType: 'password' with revealable works the same", masked(s) && s.button === "Show" && s.value === "preset", s);
	await tap("converted");
	s = await state("converted");
	check("...and reveals", s.type === "text" && s.value === "preset", s);

	s = await state("grouped");
	check("in a RowGroup: Show inside the field", s.button === "Show" && s.buttonBox.r <= s.field.r && s.buttonBox.l >= s.input.r, s);
	await tap("grouped");
	s = await state("grouped");
	check("...and reveals", s.type === "text" && s.button === "Hide", s);

	await tap("disabled");
	s = await state("disabled");
	check("a disabled field is not revealed by a tap", masked(s), s);

	await js("pwTest.$.reveal.setRevealed(true); pwTest.$.reveal.setRevealable(false);");
	s = await state("reveal");
	check("setRevealable(false) masks the field and takes the control away", masked(s) && s.button === null, s);
	await js("pwTest.$.plain.setValue('abc'); pwTest.$.plain.setRevealable(true);");
	const live = await js("var n = pwTest.$.plain.$.input.hasNode(); return !!n && n.isConnected;");
	check("setRevealable(true) on a rendered field: the field's node is the one on the page", live);
	if (!live) return finish(cdp);
	await js("pwTest.mark();");
	s = await state("plain");
	check("setRevealable(true) on a rendered field adds the control, value kept", s.button === "Show" && masked(s) && s.value === "abc", s);
	await tap("plain");
	s = await state("plain");
	check("...which reveals", s.type === "text" && s.value === "abc", s);

	check("no exceptions on the page", errors.length === 0, errors);

	finish(cdp);
}

function finish(cdp) {
	const failed = results.filter((r) => !r.ok).length;
	console.log(`\n${results.length - failed} passed, ${failed} failed`);
	cdp.close();
	process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
