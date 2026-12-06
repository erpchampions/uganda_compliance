frappe.setup.on("before_load", function () {
	if (frappe.boot.setup_wizard_completed_apps?.includes("erpnext")) return;

	const OFFLINE = "Offline Enabler";
	const ONLINE = "Online (URA)";
	// Online on hosted sites; a local install's site config makes it Offline (efris/setup_wizard.py)
	const DEFAULT_MODE = frappe.boot.efris_default_connection_mode === OFFLINE ? OFFLINE : ONLINE;
	// The Till King installer already set up the enabler: nothing to ask about it
	const ENABLER_READY = DEFAULT_MODE === OFFLINE && !!frappe.boot.efris_enabler_ready;
	const is_online = "eval:doc.efris_connection_mode=='Online (URA)'";
	const asks_enabler = "eval:doc.efris_connection_mode=='Offline Enabler' && !frappe.boot.efris_enabler_ready";
	const asks_device = "eval:!(doc.efris_connection_mode=='Offline Enabler' && frappe.boot.efris_enabler_ready)";
	const ugx = (n) => "UGX " + format_number(n, null, 0);
	const pill = (color, text) => `<span class="indicator-pill ${color}">${text}</span>`;

	// The cards are the choice. Prices come from efris/offer.py, the one place they are kept.
	function modes_html(selected, o) {
		const online_price = !o
			? ""
			: o.launch_offer_on
			? __("{0} first year", [ugx(o.launch_ugx)])
			: __("{0} a year", [ugx(o.online_ugx)]);
		const offline_line = ENABLER_READY
			? __("Already set up on this computer. Nothing else to do.")
			: __("URA's enabler on a computer at the shop. Receipts print when the internet is down.");
		const about = {
			[ONLINE]: {
				title: __("Online"),
				pills: "",
				line: __("Straight to URA over the internet. Sales wait when the internet is down."),
				price: online_price,
			},
			[OFFLINE]: {
				title: __("Offline Enabler"),
				pills: pill("green", __("Free")),
				line: offline_line,
				price: "",
			},
		};
		const card = (mode) => {
			const a = about[mode];
			const on = mode === selected;
			const border = on ? "2px solid var(--primary)" : "1px solid var(--border-color)";
			return `<div data-mode="${mode}" role="radio" aria-checked="${on}" tabindex="0"
				style="cursor:pointer;border:${border};border-radius:var(--border-radius-md);padding:${on ? 9 : 10}px 12px">
				<div><input type="radio" ${on ? "checked" : ""} tabindex="-1" style="margin:0 6px 0 0;pointer-events:none">
				<b>${a.title}</b> ${mode === DEFAULT_MODE ? pill("blue", __("Recommended")) : ""} ${a.pills}</div>
				<div class="text-muted small">${a.line}</div>
				${a.price ? `<div class="small"><b>${a.price}</b></div>` : ""}
			</div>`;
		};
		const order = DEFAULT_MODE === ONLINE ? [ONLINE, OFFLINE] : [OFFLINE, ONLINE];
		return `<div role="radiogroup" aria-label="${__("How should invoices reach URA?")}"
			style="display:grid;gap:10px;margin-bottom:6px">${order.map(card).join("")}</div>
			${o ? prices_html(o) : ""}`;
	}

	function prices_html(o) {
		const online = o.launch_offer_on
			? __("{0} the first year (launch offer until {1}), then {2} a year.", [
					ugx(o.launch_ugx),
					frappe.datetime.str_to_user(o.launch_until),
					ugx(o.online_ugx),
			  ])
			: __("{0} a year.", [ugx(o.online_ugx)]);
		return `<details class="small" style="margin-bottom:4px">
			<summary class="text-muted" style="cursor:pointer">${__("See prices and what's included")}</summary>
			<ul class="text-muted" style="margin:6px 0 0;padding-left:18px">
				<li>${__("Online:")} ${online} ${__("Support and updates for 12 months.")}</li>
				<li>${__("Manufacturers, Online: {0} a year.", [ugx(o.manufacturer_ugx)])}</li>
				<li>${__("Offline Enabler: free.")} ${__(
					"We can set it up for you from {0} one-time, plus travel ({1} a day in Kampala).",
					[ugx(o.setup_from_ugx), ugx(o.travel_kampala_ugx_per_day)]
				)} <a href="${o.terms_url}" target="_blank" rel="noopener">${__("Terms")}</a></li>
			</ul>
		</details>`;
	}

	function device_help(mode) {
		return mode === OFFLINE
			? __("The enabler's TCS number. Leave empty if we set it up for you.")
			: __("From the URA portal.");
	}

	frappe.setup.add_slide({
		name: "efris",
		title: __("EFRIS (Uganda)"),
		icon: "fa fa-file-text",
		fields: [
			{
				fieldname: "efris_setup",
				label: __("Set up EFRIS now"),
				fieldtype: "Check",
				default: 1,
				description: __("You can also do this later in E Invoicing Settings."),
			},
			{ fieldtype: "Section Break", depends_on: "eval:doc.efris_setup" },
			{ fieldname: "efris_modes_html", fieldtype: "HTML" },
			{
				fieldname: "efris_connection_mode",
				label: __("How should invoices reach URA?"),
				fieldtype: "Select",
				options: [ONLINE, OFFLINE],
				default: DEFAULT_MODE,
				hidden: 1, // chosen with the cards above
			},
			{
				fieldname: "efris_setup_service",
				label: __("Set it up for me (paid)"),
				fieldtype: "Check",
				default: 0,
				depends_on: asks_enabler,
				description: __(
					"Our team installs and registers the enabler. You pay first; we book the visit once it is paid."
				),
			},
			{
				fieldname: "efris_online_note",
				fieldtype: "HTML",
				depends_on: is_online,
				options: `<p class="small text-muted">${__(
					"Next: pay for Online, then upload your private key in E Invoicing Settings."
				)}</p>`,
			},
			{ fieldtype: "Section Break", depends_on: "eval:doc.efris_setup" },
			{ fieldname: "efris_tin", label: __("TIN"), fieldtype: "Data" },
			{
				fieldname: "efris_device_no",
				label: __("Device No"),
				fieldtype: "Data",
				depends_on: asks_device,
				description: device_help(DEFAULT_MODE),
			},
			{
				fieldname: "efris_enabler_url",
				label: __("Enabler URL"),
				fieldtype: "Data",
				default: "http://127.0.0.1:9880/efristcs/ws/tcsapp/getInformation",
				depends_on: asks_enabler,
			},
			{ fieldtype: "Column Break" },
			{
				fieldname: "efris_seller_email",
				label: __("Seller Email"),
				fieldtype: "Data",
				options: "Email",
				description: __("URA refuses invoices without it."),
			},
			{ fieldname: "efris_seller_phone", label: __("Seller Phone"), fieldtype: "Data" },
			{
				fieldname: "efris_sandbox",
				label: __("Use URA's test environment"),
				fieldtype: "Check",
				default: 1,
			},
		],
		onload: function (slide) {
			const form = slide.form;
			const $modes = form.get_field("efris_modes_html").$wrapper;
			let offer = null;
			const render = () => $modes.html(modes_html(form.get_value("efris_connection_mode"), offer));
			const choose = (mode) => {
				form.set_value("efris_connection_mode", mode).then(() => {
					form.set_df_property("efris_device_no", "description", device_help(mode));
					render();
				});
			};
			$modes.on("click", "[data-mode]", (e) => choose($(e.currentTarget).attr("data-mode")));
			$modes.on("keydown", "[data-mode]", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					choose($(e.currentTarget).attr("data-mode"));
				}
			});
			render();
			frappe
				.xcall("uganda_compliance.efris.offer.get_efris_offer")
				.then((o) => {
					offer = o;
					render();
					form.get_field("efris_setup_service").set_description(
						__("From {0} one-time, plus travel. You pay first; we book the visit once it is paid.", [
							ugx(o.setup_from_ugx),
						])
					);
				})
				.catch(() => {}); // prices help the choice; they must never block the wizard
		},
		before_show: function () {
			if (!this.form.get_value("efris_seller_email") && frappe.wizard.values.email) {
				this.form.set_value("efris_seller_email", frappe.wizard.values.email);
			}
		},
		// UX only: the server repeats these checks (efris/setup_wizard.py)
		validate: function () {
			const v = this.values;
			if (!v.efris_setup) return true;
			if (!/^\d{10}$/.test(v.efris_tin || "")) {
				frappe.msgprint(__("EFRIS TIN must be 10 digits"));
				return false;
			}
			if (!v.efris_seller_email) {
				frappe.msgprint(__("EFRIS needs the seller's email"));
				return false;
			}
			if (
				v.efris_connection_mode === OFFLINE &&
				!ENABLER_READY &&
				!v.efris_setup_service &&
				!(v.efris_device_no && v.efris_enabler_url)
			) {
				frappe.msgprint(__("Offline Enabler mode needs the Device No and the Enabler URL"));
				return false;
			}
			return true;
		},
	});
});
