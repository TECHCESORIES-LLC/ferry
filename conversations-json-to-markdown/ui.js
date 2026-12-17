(function () {
  'use strict';
  var C = window.FerryConvert;
  var drop = document.getElementById('drop');
  var input = document.getElementById('file');
  var status = document.getElementById('status');
  var result = document.getElementById('result');
  var list = document.getElementById('list');
  var dlZip = document.getElementById('dl-zip');
  var dlOne = document.getElementById('dl-one');
  var current = null;

  function say(msg, bad) { status.textContent = msg; status.classList.toggle('bad', !!bad); }
  function opts() {
    return {
      frontmatter: document.getElementById('o-fm').checked,
      datePrefix: document.getElementById('o-date').checked,
      includeTools: document.getElementById('o-tools').checked,
      includeThinking: document.getElementById('o-think').checked
    };
  }
  function save(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  async function handle(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    result.hidden = true; current = null;
    say('Reading ' + (files.length === 1 ? files[0].name : files.length + ' files') + '…');
    try {
      var texts = [];
      for (var i = 0; i < files.length; i++) {
        var file = files[i];
        if (/\.html?$/i.test(file.name)) throw new Error('That is the HTML version of Google Takeout. Export again with the format set to JSON, then choose MyActivity.json from the Gemini Apps folder.');
        if (/\.zip$/i.test(file.name)) {
          var got = await C.readZipConversations(await file.arrayBuffer());
          if (!got.length && files.length === 1) throw new Error('No conversations.json (ChatGPT, Claude) or Gemini Apps MyActivity.json inside that ZIP.');
          texts = texts.concat(got);
        } else {
          texts.push({ name: file.name, text: await file.text() });
        }
      }
      if (!texts.length) throw new Error('No conversations.json (ChatGPT, Claude) or Gemini Apps MyActivity.json inside those files.');
      var all = [], seen = {};
      texts.forEach(function (t) {
        var data = JSON.parse(t.text);
        if (!Array.isArray(data)) throw new Error((files.length > 1 ? t.name + ' is' : 'That file is') + ' JSON, but not a list of conversations.');
        data.forEach(function (c) {
          var id = c && (c.conversation_id || c.id || c.uuid || (c.create_time ? (c.title || '') + '|' + c.create_time : ''));
          if (id) { if (seen[id]) return; seen[id] = 1; }
          all.push(c);
        });
      });
      run(all);
    } catch (e) {
      say(e && e.message && !/JSON at position|Unexpected token/.test(e.message) ? e.message : 'That file could not be read as a ChatGPT, Claude or Gemini export.', true);
    }
  }

  function run(all) {
    var res = C.convertAll(all, opts());
    current = { all: all, res: res };
    var src = res.kind === 'chatgpt' ? 'ChatGPT' : res.kind === 'claude' ? 'Claude' : 'Gemini';
    if (!res.files.length) { say('No conversations found in that file. Is it conversations.json from ChatGPT or Claude, or MyActivity.json from Gemini?', true); return; }
    say(res.files.length + ' ' + src + (res.files.length === 1 ? ' chat' : ' chats') + ' converted. Nothing left your computer.');
    list.innerHTML = res.files.slice(0, 200).map(function (f) {
      return '<li><span>' + esc(f.title) + '</span><small>' + (f.date || '') + ' · ' + f.turns + (f.turns === 1 ? ' turn' : ' turns') + '</small></li>';
    }).join('') + (res.files.length > 200 ? '<li><small>…and ' + (res.files.length - 200) + ' more</small></li>' : '');
    result.hidden = false;
    if (window.goatcounter && window.goatcounter.count) {
      window.goatcounter.count({ path: 'converter-' + res.kind, title: 'converter used', event: true });
    }
  }

  ['o-fm', 'o-date', 'o-tools', 'o-think'].forEach(function (id) {
    document.getElementById(id).addEventListener('change', function () { if (current) run(current.all); });
  });
  dlZip.addEventListener('click', function () {
    if (!current) return;
    save(C.makeZip(current.res.files), current.res.kind + '-chats-markdown.zip');
  });
  dlOne.addEventListener('click', function () {
    if (!current) return;
    var text = current.res.files.map(function (f) { return f.text; }).join('\n\n---\n\n');
    save(new Blob([text], { type: 'text/markdown' }), current.res.kind + '-chats.md');
  });
  input.addEventListener('change', function () { handle(input.files); });
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { handle(e.dataTransfer.files); });
  if (!('DecompressionStream' in window)) document.getElementById('zipnote').hidden = false;
})();
