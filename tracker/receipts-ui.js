/* Receipts & reimbursements: snap or upload a receipt, log it, email the request to the team Gmail. */
(function (root) {
  var TW = root.TW, UI = TW.ui, h = UI.h, money = UI.money;
  var OPTS = TW.SCHEMAS.receipts.fields.filter(function (f) { return f.k === "category"; })[0].o;

  // shrink a photo to a ~1200px JPEG so it emails fast and fits limits
  function compress(file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onerror = function () { rej(new Error("Could not read the photo.")); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { rej(new Error("That file is not an image.")); };
        img.onload = function () {
          var k = Math.min(1, 1200 / Math.max(img.width, img.height)), c = document.createElement("canvas");
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          res(c.toDataURL("image/jpeg", 0.8));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  UI.routes.receipts = function (view) {
    UI.setTitle("Receipts & Reimbursements", "Log a receipt and email the request to the team Gmail");
    var rows = TW.store.rows("receipts");
    var owed = rows.filter(function (r) { return r.status !== "Reimbursed" && r.status !== "Denied"; });
    var owedTotal = owed.reduce(function (a, r) { return a + (Number(r.amount) || 0); }, 0);
    var img = null, today = new Date().toISOString().slice(0, 10);

    var f = {};
    function inp(k, l, attrs, el) { f[k] = el || h("input", attrs || {}); return h("label", { class: "fld" }, [l, f[k]]); }
    var cat = h("select", {}, OPTS.map(function (o) { return h("option", { value: o }, o); }));
    var prev = h("img", { style: "max-width:220px;max-height:220px;border-radius:10px;display:none;margin-top:8px" });
    var photo = h("input", { type: "file", accept: "image/*", capture: "environment", onchange: function () {
      var file = photo.files[0]; if (!file) return;
      compress(file).then(function (d) { img = d; prev.src = d; prev.style.display = "block"; }).catch(function (e) { UI.toast(e.message); });
    } });
    var msg = h("p", { class: "note" }, "");
    var form = h("div", { class: "panel", style: "max-width:640px" }, [
      h("h3", {}, "New receipt"),
      h("div", { class: "formgrid" }, [
        inp("paid_by", "Who paid (to be paid back)", { placeholder: "Name" }),
        inp("contact_email", "Their email (optional)", { type: "email", placeholder: "name@email.com" }),
        inp("vendor", "Vendor / store", { placeholder: "Home Depot" }),
        inp("amount", "Amount ($)", { inputmode: "decimal", placeholder: "45.10" }),
        inp("date", "Purchase date", { type: "date", value: today }),
        inp("category", "Category", null, cat),
        inp("purpose", "What it was for", { placeholder: "Aluminum tubing for chassis" })]),
      h("label", { class: "fld" }, ["Receipt photo", photo]), prev,
      h("div", { class: "bar" }, [
        h("button", { class: "btn", onclick: function () { save(false); } }, "Save only"),
        h("button", { class: "btn pri", onclick: function () { save(true); } }, "Save and email reimbursement request")]),
      msg,
      h("p", { class: "note" }, "Emails go to the Gmail on your Apps Script account (or the REIMBURSE_TO address you set). The photo is attached to the email only. It is not stored in the Hub or the repo.")]);

    function save(send) {
      var rec = { date: f.date.value, vendor: f.vendor.value.trim(), amount: f.amount.value.trim(), category: cat.value, paid_by: f.paid_by.value.trim(), contact_email: f.contact_email.value.trim(), purpose: f.purpose.value.trim(), status: "Needs review" };
      if (!rec.vendor || !rec.paid_by || !(parseFloat(rec.amount.replace(/[^0-9.]/g, "")) > 0)) { msg.textContent = "Add who paid, the vendor, and the amount."; return; }
      rec.amount = parseFloat(rec.amount.replace(/[^0-9.]/g, ""));
      var saved = TW.store.upsert("receipts", rec); rec._id = (saved && saved._id) || rec._id;
      if (!send) { UI.toast("Saved."); UI.refresh(); return; }
      msg.textContent = "Sending...";
      TW.api.sendReceipt(rec, img).then(function (r) {
        if (!r.ok) throw new Error(r.error || "not sent");
        rec.status = "Submitted"; rec.emailed_on = new Date().toISOString().slice(0, 16).replace("T", " ");
        TW.store.upsert("receipts", rec); UI.toast("Emailed to " + r.sentTo); UI.refresh();
      }).catch(function (e) { msg.textContent = "Saved, but the email did not send: " + e.message; });
    }

    view.appendChild(h("div", { class: "grid kpis" }, [
      h("div", { class: "kpi hi" }, [h("div", { class: "v" }, money(owedTotal)), h("div", { class: "l" }, "Still owed to people"), h("div", { class: "d" }, owed.length + " receipts open")]),
      h("div", { class: "kpi" }, [h("div", { class: "v" }, String(rows.length)), h("div", { class: "l" }, "Receipts logged")])]));
    view.appendChild(form);

    var list = h("div", { class: "panel" }, [h("h3", {}, "Open requests")]);
    if (!owed.length) list.appendChild(h("p", { class: "note" }, "Nothing waiting. Everyone is paid back."));
    owed.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); }).forEach(function (r) {
      list.appendChild(h("div", { class: "bar", style: "justify-content:space-between;border-top:1px solid #1a2742;padding:8px 0" }, [
        h("span", {}, [h("b", {}, r.paid_by + " "), money(r.amount) + " at " + r.vendor + " (" + (r.date || "") + ") " + (r.status ? "[" + r.status + "]" : "")]),
        h("button", { class: "btn", onclick: function () {
          var how = prompt("How did you pay " + r.paid_by + " back? (Zelle, Check, Cash, Venmo, Other)", r.method || "Zelle");
          if (how === null) return; r.status = "Reimbursed"; r.method = how.trim() || "Other"; r.reimbursed_on = new Date().toISOString().slice(0, 10);
          TW.store.upsert("receipts", r); UI.refresh();
        } }, "Mark paid back")]));
    });
    view.appendChild(list);
  };
})(window);
