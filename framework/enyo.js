/* Enyo v1.0 | Copyright 2011-2012 Hewlett-Packard Development Company, L.P. | enyojs.com | enyojs.com/license */
// we may have been assigned an enyo instance by a window opener
enyo = window.enyo || {};

(function(){
	var thisScript = "enyo.js";
	// FIXME: Iframes don't have PalmSystem atm, so we need to work around it.
	if(!window.PalmSystem && window.parent && window.parent.PalmSystem) {
		window.PalmSystem = window.parent.PalmSystem;
	}
	var parseUrlArgs = function(inUrlArgs) {
		var args = inUrlArgs.split("&");
		for (var i=0, a, nv; a=args[i]; i++) {
			nv = args[i] = a.split("=");
			enyo.args[nv[0]] = nv.length > 1 ? nv[1] : true;
		}
	};

	var locateScript = function(inName) {
		var scripts = document.getElementsByTagName("script");
		for (var i=0, s, src, l=inName.length; s=scripts[i]; i++) {
			src = s.getAttribute("src") || "";
			if (src.slice(-l) == inName) {
				// grab arguments off the script element
				var launchArgs = s.getAttribute("launch")
				if (launchArgs) {
					parseUrlArgs(launchArgs);
				}
				return src.slice(0, -l -1);
			}
		}
	};

	var script = function(inSrc, inBody) {
		document.write('<script ' + (inSrc ? 'src="' + inSrc + '"' : "") + ' type="text/javascript">' + (inBody || "") + "</script>");
	};

	// launch arguments
	enyo.args = {};

	// process input arguments into an object
	// TODO: may need to acquire args from other sources too
	parseUrlArgs(location.search.slice(1));

	// infer the framework path from the document, unless the user has specified one
	// also, acquire args from framework boot script tag
	enyo.enyoPath = enyo.args.enyoPath || locateScript(thisScript);

	// use debug mode only if explicitly indicated
	if (enyo.args.debug || enyo.args.manual) {
		// in debug mode, enyo maps to /source, where resources must reside
		enyo.enyoPath += "/source";
		// bootstrap loader
		script(enyo.enyoPath + "/dependency-loader.js");
		// auto-load dependency tree, unless explicitly prevented
		if (!enyo.args.manual) {
			script(null, 'enyo.depends("$enyo/enyo");');
		}
	} else {
		// in non-debug mode, enyo maps to /build, where resources must reside
		enyo.enyoPath += "/build";
		// use build mode if explicitly indicated, or if there is no builtin
		// TODO: we may have multiple versions of enyoBuiltin
		if (enyo.args.build || !window.enyoBuiltin) {
			enyo.isBuild = true;
			script(enyo.enyoPath + "/enyo-build.js");
		} 
		// otherwise, use builtin
		else {
			// initialize the builtin for this window context
			window.enyoBuiltin.setup(window);
		}
	}

	// WebSQL, which many apps keep their data in and Chromium no longer has,
	// on SQLite in WebAssembly (LuneOS); before the app, which may open a
	// database as it loads
	if (typeof window.openDatabase !== "function") {
		script("/usr/palm/frameworks/websql/websql.js");
	}

	// webOS's browser had Media.Event, AudioTag and an audio element's .palm,
	// which apps use without loading anything (LuneOS: legacy-media-framework)
	if (typeof window.Media === "undefined") {
		script("/usr/palm/frameworks/media/media.js");
	}

	// A hybrid app's PDK plugin (enyo.Hybrid's <object
	// type="application/x-palm-remote">), run by pdk-hybridd (pdk-luneos);
	// it does nothing in a page without one
	if (!window.__luneosPdkHybrid) {
		script("/usr/palm/frameworks/pdkhybrid/hybrid.js");
	}

	// PalmSystem calls webOS's WebAppMgr had and LuneOS's has not. Enyo's
	// own enyo.windows.setWindowProperties makes the first unguarded, and
	// apps call both directly.
	var ps = window.PalmSystem;
	var define = function(inName, inValue) {
		if (ps[inName] !== undefined) {
			return;
		}
		try {
			ps[inName] = inValue;
		} catch (e) {
			Object.defineProperty(ps, inName, {value: inValue, writable: true, configurable: true});
		}
	};
	if (ps) {
		// WebAppMgr has the singular setWindowProperty(key, value)
		define("setWindowProperties", function(inProps) {
			if (!inProps || typeof ps.setWindowProperty !== "function") {
				return;
			}
			for (var k in inProps) {
				if (Object.prototype.hasOwnProperty.call(inProps, k)) {
					ps.setWindowProperty(k, String(inProps[k]));
				}
			}
		});
		// the system's notification sounds are not the page's to play
		define("playSoundNotification", function() {});

		// webOS gave the locale as "en_us", WebAppMgr gives "en-US";
		// enyo.g11n.Locale splits on "_" only, so its language would be
		// "en-US" and its region none, and no resources/en_us file would be
		// found. Give the webOS form: language_region, lower case.
		var loc = Object.getOwnPropertyDescriptor(ps, "locale");
		if (loc && loc.configurable && (loc.get || typeof loc.value === "string")) {
			var webOSLocale = function(inTag) {
				var m = typeof inTag === "string" &&
					/^([A-Za-z]{2,3})[-_](?:[A-Za-z]{4}[-_])?([A-Za-z]{2}|[0-9]{3})$/.exec(inTag);
				return m ? m[1].toLowerCase() + "_" + m[2].toLowerCase() : inTag;
			};
			Object.defineProperty(ps, "locale", {
				configurable: true,
				enumerable: loc.enumerable,
				get: function() {
					return webOSLocale(loc.get ? loc.get.call(ps) : loc.value);
				}
			});
		}
	}

	// A few apps decide what they are running on from deviceInfo in a way
	// only a webOS device of the time answered as they expect. For those apps
	// alone, deviceInfo carries the fields below; everything else in it is
	// the device's own, and no other app is told anything but the truth.
	//   org.webosarchive.readontouch: ReadOnTouch PRO starts only on the
	//   models it was sold for ("TouchPad", "Pre3", "Emulator", "TouchPad
	//   Go") and shows a "buy the other version" page anywhere else; its
	//   phone layout is the Pre3's.
	//   de.zefanjas.biblez.enyo: BibleZ HD takes keyboardAvailable to mean
	//   a phone (every webOS phone had a keyboard) and only then slides its
	//   panes into view one at a time; without it the module list stays off
	//   a phone's screen.
	var legacyDeviceFor = {
		"org.webosarchive.readontouch": {modelName: "Pre3", modelNameAscii: "Pre3"},
		"de.zefanjas.biblez.enyo": {keyboardAvailable: true}
	};
	var appId = ps && typeof ps.identifier === "string" ? ps.identifier.split(" ")[0] : "";
	var fields = Object.prototype.hasOwnProperty.call(legacyDeviceFor, appId) ? legacyDeviceFor[appId] : null;
	var info = fields && Object.getOwnPropertyDescriptor(ps, "deviceInfo");
	if (info && info.configurable && (info.get || typeof info.value === "string")) {
		Object.defineProperty(ps, "deviceInfo", {
			configurable: true,
			enumerable: info.enumerable,
			get: function() {
				var text = info.get ? info.get.call(ps) : info.value;
				try {
					var d = JSON.parse(text);
					for (var k in fields) {
						if (Object.prototype.hasOwnProperty.call(fields, k)) {
							d[k] = fields[k];
						}
					}
					return JSON.stringify(d);
				} catch (e) {
					return text;
				}
			}
		});
	}

	// boot the application
	script(enyo.args.app || "depends.js");
})();
