/* VinaX console — Room Reports (Listen Together).
 * What people reported in rooms, and who is kept out of them.
 * Route: GET /api/admin/room-reports[?status=closed] and ?photo=<report id>,
 * POST { action: dismiss | remove | ban | unban } (editor). A reported photo
 * is loaded only when an admin asks to see it. */
(function () {
  'use strict';
  var VX = window.VX, h = VX.h, ui = VX.ui, fmt = VX.fmt, arr = VX.arr, obj = VX.obj;
  var API = '/api/admin/room-reports';
  var REASON = { photo: 'A photo', abuse: 'Rude or threatening', spam: 'Spam', other: 'Something else' };
  var OUTCOME = { dismissed: 'Nothing wrong', removed: 'Removed from the room', banned: 'Banned from rooms' };
  var LENGTHS = [{ value: '1', label: '1 day' }, { value: '30', label: '30 days' }, { value: '', label: 'Until I lift it' }];

  function name(r) { var a = obj(r.about); return a.name || obj(a.user).name || 'Someone'; }
  function done(res, text, ctx) {
    VX.toast(res.ok ? text : 'Something went wrong — ' + res.message, res.ok ? 'ok' : 'bad');
    if (res.ok) ctx.refresh();
  }
  function act(body, text, ctx) { return VX.api.post(API, body).then(function (res) { done(res, text, ctx); }); }

  function seePhoto(r) {
    return VX.api.get(API, { photo: r.id }, { fresh: true }).then(function (res) {
      if (!res.ok) { VX.toast('Something went wrong — ' + res.message, 'bad'); return; }
      var src = obj(res.data).photo;
      VX.modal({ title: 'Reported photo', body: src ? h('img.report-photo', { src: src, alt: 'The photo ' + name(r) + ' sent' }) : ui.empty('The photo is gone', 'A reported photo is kept for 7 days at most.'), actions: [{ label: 'Close', kind: 'primary' }] });
    });
  }
  function remove(r, ctx) {
    return VX.confirm({ title: 'Remove ' + name(r) + ' from room ' + r.room + '?', body: 'What was reported goes, and they cannot come back into this room. They can still join other rooms.', danger: true, confirmLabel: 'Remove' })
      .then(function (ok) { if (ok) return act({ action: 'remove', id: r.id }, 'Removed ✓', ctx); });
  }
  function ban(r, ctx) {
    var days = '30';
    VX.modal({
      title: 'Ban ' + name(r) + ' from rooms?',
      body: [
        h('p', 'Everything they wrote or sent in room ' + r.room + ' goes, and they cannot start or join any room. If it is their own room, it ends.'),
        ui.dropdown('For how long', LENGTHS, days, function (v) { days = v; }),
        h('p.muted.small', obj(r.about).user ? 'The ban holds on this device and on their account, on any device.' : 'They are not signed in, so the ban holds on this device only.')
      ],
      actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Ban', kind: 'danger', onClick: function (close) {
        var body = { action: 'ban', id: r.id };
        if (days) body.days = Number(days);
        return act(body, name(r) + ' is banned ✓', ctx).then(close);
      } }]
    });
  }

  function what(r) {
    var line = obj(r.line);
    if (line.photo) return r.status === 'closed' ? h('span.muted', 'A photo (deleted)') : ui.button('See photo', { kind: 'ghost', small: true, icon: 'image', ariaLabel: 'See the photo ' + name(r) + ' sent', onClick: function () { return seePhoto(r); } });
    return line.text ? h('q', fmt.trunc(line.text, 160)) : h('span.muted', 'The person, not one message');
  }
  function person(a, fallback) {
    var u = obj(a.user);
    return ui.media(u.picture, a.name || u.name || fallback, u.email || 'Not signed in', true);
  }

  function reports(rows, closed, ctx) {
    var edit = VX.can('edit');
    var cols = [
      { key: 'about', label: 'Who', always: true, sortVal: name, csv: name, render: function (r) { return h('div', person(obj(r.about), 'Someone'), obj(r.about).reports > 1 ? ui.pill('Reported by ' + obj(r.about).reports + ' people', 'bad') : null); } },
      { key: 'reason', label: 'Why', render: function (r) { return REASON[r.reason] || 'Something else'; } },
      { key: 'line', label: 'What', sort: false, csv: function (r) { var l = obj(r.line); return l.photo ? 'photo' : l.text || ''; }, render: what },
      { key: 'room', label: 'Room', render: function (r) { return h('div', ui.mono(r.room), h('div.cell-sub', (r.isPublic ? 'Public' : 'Private') + (r.live ? '' : ', ended'))); } },
      { key: 'at', label: 'When', nowrap: true, render: function (r) { return ui.ago(r.at); } }
    ];
    if (closed) cols.push({ key: 'outcome', label: 'What was done', render: function (r) { return h('div', OUTCOME[r.outcome] || '—', h('div.cell-sub', r.closedBy || '')); } });
    else cols.push({ key: 'actions', label: '', sort: false, render: function (r) {
      return h('div.toolbar',
        ui.button('Nothing wrong', { kind: 'ghost', small: true, disabled: !edit, ariaLabel: 'Close the report about ' + name(r), onClick: function () { return act({ action: 'dismiss', id: r.id }, 'Report closed ✓', ctx); } }),
        ui.button('Remove', { small: true, disabled: !edit, ariaLabel: 'Remove ' + name(r) + ' from the room', onClick: function () { return remove(r, ctx); } }),
        ui.button('Ban', { kind: 'danger', small: true, icon: 'lock', disabled: !edit, ariaLabel: 'Ban ' + name(r) + ' from rooms', onClick: function () { ban(r, ctx); } }));
    } });
    return ui.card({ title: closed ? 'Closed reports' : 'Waiting for you', sub: closed ? 'The newest 200' : 'Newest first. A message or person several people reported is worth looking at first.', pad: false, body: ui.dataTable({
      columns: cols, rows: rows, rowId: function (r) { return String(r.id); }, sortKey: 'at', exportName: 'vinax-room-reports', search: rows.length > 10 ? 'Search reports…' : false,
      empty: closed ? { title: 'No closed reports yet' } : { title: 'Nothing to look at', hint: 'When someone reports a person or a photo in a room, it shows here and on your phone (Smart Alerts).' }
    }) });
  }

  function banned(rows, ctx) {
    return ui.card({ title: 'Kept out of rooms', sub: 'They can still use the rest of VinaX.', pad: false, body: ui.dataTable({
      columns: [
        { key: 'name', label: 'Who', always: true, render: function (r) { return person(r, 'Someone'); } },
        { key: 'reason', label: 'Why', render: function (r) { return REASON[r.reason] || 'Something else'; } },
        { key: 'at', label: 'Since', render: function (r) { return ui.ago(r.at); } },
        { key: 'until', label: 'Until', render: function (r) { return r.until ? fmt.date(r.until) : 'You lift it'; } },
        { key: 'by', label: 'By' },
        { key: 'actions', label: '', sort: false, render: function (r) { return ui.button('Let back in', { small: true, disabled: !VX.can('edit'), ariaLabel: 'Let ' + (r.name || 'them') + ' back into rooms', onClick: function () { return act({ action: 'unban', id: r.id }, 'They can join rooms again ✓', ctx); } }); } }
      ],
      rows: rows, rowId: function (r) { return String(r.id); }, sortKey: 'at', exportName: 'vinax-room-bans', search: rows.length > 10 ? 'Search people…' : false,
      empty: { title: 'Nobody is banned' }
    }) });
  }

  VX.page({
    id: 'room-reports', title: 'Room Reports', group: 'Home', icon: 'shield', order: 4.5,
    desc: 'People and photos reported in Listen Together rooms, and who is kept out of them.',
    keywords: 'report abuse photo ban block remove moderation listen together rooms safety',
    render: function (host, ctx) {
      var closed = ctx.params.show === 'closed';
      return ui.load(host, function () { return VX.api.get(API, { status: closed ? 'closed' : 'open' }, { fresh: true }); }, function (d) {
        var gate = ui.gate(d, ctx);
        if (gate) return gate;
        return [
          ui.readOnlyNote(),
          h('div.toolbar', ui.segmented([{ value: 'open', label: 'Open' + (d.open ? ' (' + fmt.num(d.open) + ')' : '') }, { value: 'closed', label: 'Closed' }], closed ? 'closed' : 'open', function (v) { ctx.setParam('show', v === 'closed' ? 'closed' : ''); ctx.refresh(); }, 'Which reports')),
          reports(arr(d.reports), closed, ctx),
          banned(arr(d.bans), ctx)
        ];
      });
    }
  });
})();
