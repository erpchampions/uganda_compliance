frappe.setup.on("before_load", function () {
	if (frappe.boot.setup_wizard_completed_apps?.includes("erpnext")) return;

	const OFFLINE = "Offline Enabler";
	const ONLINE = "Online (URA)";
	// Online on hosted sites; a local install's site config makes it Offline (efris/setup_wizard.py)
	const DEFAULT_MODE = frappe.boot.efris_default_connection_mode === OFFLINE ? OFFLINE : ONLINE;
	const recommended = (mode) =>
		mode === DEFAULT_MODE ? `<span class="indicator-pill blue">${__("Recommended")}</span>` : "";
	const is_offline = "eval:doc.efris_connection_mode=='Offline Enabler'";
	const is_online = "eval:doc.efris_connection_mode=='Online (URA)'";
	const ugx = (n) => "UGX " + format_number(n, null, 0);

	// Prices come from efris/offer.py, the one place they are kept
	function modes_html(o) {
		const online = o.launch_offer_on
			? `<s class="text-muted">${ugx(o.online_ugx)} / USD ${o.online_usd}</s>
			   <b>${ugx(o.launch_ugx)} / USD ${o.launch_usd}</b> ${__("first year")}
			   <span class="indicator-pill orange">${__("Launch offer until {0}", [
					frappe.datetime.str_to_user(o.launch_until),
				])}</span>`
			: `<b>${ugx(o.online_ugx)} / USD ${o.online_usd}</b> ${__("a year")}`;
		const card = (mode) =>
			mode === DEFAULT_MODE
				? "border:2px solid var(--primary);border-radius:var(--border-radius-md);padding:10px 12px"
				: "border:1px solid var(--border-color);border-radius:var(--border-radius-md);padding:10px 12px";
		const offline_card = `<div style="${card(OFFLINE)}">
				<b>${__("Offline Enabler")}</b>
				${recommended(OFFLINE)}
				<span class="indicator-pill green">${__("Free")}</span>
				<div class="text-muted small">${__(
					"URA's enabler runs beside ERPNext. Fiscal receipts print even when the internet is down; invoices reach URA when it is back."
				)}</div>
			</div>`;
		const online_card = `<div style="${card(ONLINE)}">
				<b>${__("Online")}</b> ${recommended(ONLINE)} <span class="indicator-pill gray">${__("Paid · yearly")}</span>
				<div class="text-muted small">${__(
					"Straight to URA over the internet, no enabler to run. Sales wait when the internet is down."
				)}</div>
				<div class="small">${online}</div>
				<div class="text-muted small">${__(
					"Support and updates for 12 months; renew at full price only if you want. Manufacturers: {0} / USD {1} a year.",
					[ugx(o.manufacturer_ugx), o.manufacturer_usd]
				)}</div>
			</div>`;
		const cards = DEFAULT_MODE === ONLINE ? online_card + offline_card : offline_card + online_card;
		return `<div style="display:grid;gap:10px;margin-bottom:8px">${cards}</div>`;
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
				options: DEFAULT_MODE === ONLINE ? [ONLINE, OFFLINE] : [OFFLINE, ONLINE],
				default: DEFAULT_MODE,
			},
			{
				fieldname: "efris_setup_service",
				label: __("Set it up for me (paid)"),
				fieldtype: "Check",
				default: 0,
				depends_on: is_offline,
				description: __(
					"Our team installs and registers the enabler. You pay first; we book the visit once it is paid."
				),
			},
			{
				fieldname: "efris_online_note",
				fieldtype: "HTML",
				depends_on: is_online,
				options: `<p class="small text-muted">${__(
					"After setup you get a link to pay for Online. Then upload your private key in E Invoicing Settings to switch it on."
				)}</p>`,
			},
			{ fieldtype: "Section Break", depends_on: "eval:doc.efris_setup" },
			{ fieldname: "efris_tin", label: __("TIN"), fieldtype: "Data" },
			{
				fieldname: "efris_device_no",
				label: __("Device No"),
				fieldtype: "Data",
				description: __(
					"From the URA portal, or the enabler's TCS number. Leave empty if we set it up for you."
				),
			},
			{
				fieldname: "efris_enabler_url",
				label: __("Enabler URL"),
				fieldtype: "Data",
				default: "http://127.0.0.1:9880/efristcs/ws/tcsapp/getInformation",
				depends_on: is_offline,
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
			frappe
				.xcall("uganda_compliance.efris.offer.get_efris_offer")
				.then((o) => {
					slide.form.get_field("efris_modes_html").$wrapper.html(modes_html(o));
					slide.form.get_field("efris_setup_service").set_description(
						__(
							"From {0} one-time. Travel extra: {1} a day in Kampala; outside Kampala per our {2}terms{3}. You pay first; we book the visit once it is paid.",
							[
								ugx(o.setup_from_ugx),
								ugx(o.travel_kampala_ugx_per_day),
								`<a href="${o.terms_url}" target="_blank" rel="noopener">`,
								"</a>",
							]
						)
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
