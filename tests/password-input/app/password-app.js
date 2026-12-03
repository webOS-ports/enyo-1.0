// The test app: one PasswordInput of each way an app declares one. Each
// field's <input> is marked data-pw="<name>" and its Show/Hide control
// data-pw-reveal="<name>", for the suite.

enyo.kind({
	name: "PwTest.App",
	kind: enyo.VFlexBox,
	components: [
		{className: "pw-row", components: [
			{kind: "PasswordInput", name: "plain", hint: "plain"}
		]},
		{className: "pw-row", components: [
			{kind: "PasswordInput", name: "reveal", revealable: true, hint: "revealable"}
		]},
		// An app asking for the smart text options a password must not have
		{className: "pw-row", components: [
			{kind: "PasswordInput", name: "smart", revealable: true, autocorrect: true, spellcheck: true,
				autoCapitalize: "sentence", autoWordComplete: true}
		]},
		// As an app converted from {kind: "Input", inputType: "password"}
		{className: "pw-row", components: [
			{kind: "PasswordInput", name: "converted", revealable: true, inputType: "password", value: "preset"}
		]},
		{className: "pw-row", components: [
			{kind: "RowGroup", components: [
				{kind: "PasswordInput", name: "grouped", revealable: true, alwaysLooksFocused: true}
			]}
		]},
		{className: "pw-row", components: [
			{kind: "PasswordInput", name: "disabled", revealable: true, disabled: true, value: "secret"}
		]}
	],
	rendered: function() {
		this.inherited(arguments);
		this.mark();
	},
	// Marks the nodes again; a re-render (setRevealable on a rendered
	// field) makes new ones.
	mark: function() {
		var names = ["plain", "reveal", "smart", "converted", "grouped", "disabled"];
		for (var i = 0, n; n = names[i]; i++) {
			var f = this.$[n];
			f.$.input.hasNode().setAttribute("data-pw", n);
			if (f.$.revealButton && f.$.revealButton.hasNode()) {
				f.$.revealButton.node.setAttribute("data-pw-reveal", n);
			}
		}
	}
});
