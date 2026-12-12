/* Check-in Station: QR poster for the public check-in page + who is clocked in right now. */
(function (root) {
  var TW = root.TW, UI = TW.ui, h = UI.h;

  function checkinUrl() {
    var u = location.href.split("#")[0].split("?")[0];
    return u.replace(/\/tracker\/(index\.html)?$/, "/checkin/").replace(/\/tracker\/[^/]*$/, "/checkin/");
  }
  function qrSvg(text) {
    var qr = root.qrcode(0, "M"); qr.addData(text); qr.make();
    return qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
  }

  UI.routes.station = function (view) {
    UI.setTitle("Check-in Station", "Print this poster. Students scan it, clock in, clock out. Hours land in your sheet.");
    var url = checkinUrl(), code = "";
    try { code = localStorage.getItem("tw_poster_code") || ""; } catch (e) {}
    var codeIn = h("input", { class: "inp auto", placeholder: "e.g. 4821", value: code, maxlength: "20", oninput: function () { try { localStorage.setItem("tw_poster_code", codeIn.value); } catch (e) {} draw(); } });
    var poster = h("div", { class: "poster" });
    function draw() {
      poster.innerHTML = "";
      poster.appendChild(h("div", { class: "pt" }, "Terawatts 6904"));
      poster.appendChild(h("div", { class: "ps" }, "Scan to clock in and out"));
      poster.appendChild(h("div", { class: "pq", html: qrSvg(url) }));
      poster.appendChild(h("div", { class: "pu" }, url.replace(/^https?:\/\//, "")));
      if (codeIn.value.trim()) poster.appendChild(h("div", { class: "pc" }, ["Event code ", h("b", {}, codeIn.value.trim())]));
      poster.appendChild(h("div", { class: "pf" }, "Students, mentors, volunteers and community guests all welcome."));
    }
    draw();
    view.appendChild(h("div", { class: "grid", style: "grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;align-items:start" }, [
      h("div", { class: "panel noprint" }, [
        h("h3", {}, "Poster"),
        h("p", { class: "note" }, "The code printed here is only text. The real code is the CHECKIN_CODE value in your Apps Script project (Project Settings > Script Properties). Type it here so it prints on the poster."),
        h("p", { class: "note", style: "margin-bottom:4px" }, "Event code to print"), codeIn,
        h("div", { class: "bar" }, [h("button", { class: "btn pri", onclick: function () { window.print(); } }, "Print poster"),
          h("a", { class: "btn", href: url, target: "_blank", rel: "noopener" }, "Open check-in page")]),
        h("p", { class: "note" }, "Tip: for a shared tablet by the door, open the check-in page and tick \"Shared tablet\". It forgets people between check-ins.")]),
      poster]));

    var nowBox = h("div", { class: "panel noprint" }, [h("h3", {}, "Here right now")]);
    view.appendChild(nowBox);
    function drawNow() {
      while (nowBox.children.length > 1) nowBox.removeChild(nowBox.lastChild);
      var open = TW.store.rows("attendance").filter(function (r) { return r.status === "Open"; });
      var bar = h("div", { class: "bar" }, [h("button", { class: "btn", onclick: function () {
        var b = this; b.disabled = true; b.textContent = "Refreshing...";
        TW.api.sync(function () {}).then(function () { UI.refresh(); }).catch(function (e) { UI.toast("Sync failed: " + e.message, 6000); b.disabled = false; b.textContent = "Refresh from sheet"; });
      } }, "Refresh from sheet")]);
      nowBox.appendChild(bar);
      if (!open.length) { nowBox.appendChild(h("p", { class: "note" }, "Nobody is clocked in (as of the last sync).")); return; }
      open.sort(function (a, b) { return String(a.check_in).localeCompare(String(b.check_in)); }).forEach(function (r) {
        var t = r.check_in ? new Date(r.check_in).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
        nowBox.appendChild(h("div", { class: "bar", style: "justify-content:space-between;border-top:1px solid #1a2742;padding:8px 0" }, [
          h("span", {}, [h("b", {}, r.person + " "), (r.person_type || "") + (r.team ? " (" + r.team + ")" : "") + " · " + (r.activity || "")]), h("span", { class: "note" }, "since " + t)]));
      });
    }
    drawNow();
  };
})(window);
