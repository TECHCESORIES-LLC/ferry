// Ferry free converter: ChatGPT, Claude or Gemini (Takeout) data export -> Markdown files.
// Runs entirely in the browser. Nothing is uploaded.
(function (root) {
  'use strict';

  // ---------- helpers ----------
  var PUA_CITE = /[^]*/g;      // ChatGPT inline citation markers
  var PUA_ANY = /[-]/g;

  function clean(s) { return String(s || '').replace(PUA_CITE, '').replace(PUA_ANY, ''); }

  function iso(t) {
    if (t === null || t === undefined || t === '') return '';
    var d = typeof t === 'number' ? new Date(t * 1000) : new Date(t);
    return isNaN(d) ? '' : d.toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  function yamlStr(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ') + '"'; }

  function slug(s) {
    var out = String(s || 'untitled')
      .replace(/[\u0000-\u001f<>:"\/\\|?*\u007f]/g, ' ')
      .replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '');
    return out || 'untitled';
  }

  function fence(code, lang) {
    code = String(code || '');
    var ticks = '```';
    while (code.indexOf(ticks) !== -1) ticks += '`';
    return ticks + (lang || '') + '\n' + code.replace(/\n$/, '') + '\n' + ticks;
  }

  // ---------- ChatGPT ----------
  function isChatGPT(arr) { return Array.isArray(arr) && arr.length && arr[0] && typeof arr[0].mapping === 'object'; }

  function gptPartText(p) {
    if (typeof p === 'string') return p;
    if (!p || typeof p !== 'object') return '';
    if (p.content_type === 'image_asset_pointer') return '*[image]*';
    if (p.content_type === 'audio_transcription' && p.text) return p.text;
    if (p.content_type && /audio|video/.test(p.content_type)) return '*[' + p.content_type.replace(/_/g, ' ') + ']*';
    if (typeof p.text === 'string') return p.text;
    return '';
  }

  function gptMessageText(msg) {
    var c = msg.content || {};
    var t = c.content_type;
    if (t === 'text' || t === 'multimodal_text') {
      return (c.parts || []).map(gptPartText).filter(function (x) { return x && x.trim(); }).join('\n\n');
    }
    if (t === 'code') return fence(c.text, c.language && c.language !== 'unknown' ? c.language : '');
    if (t === 'execution_output') return fence(c.text, 'text');
    if (t === 'tether_quote') return c.text ? '> ' + String(c.text).replace(/\n/g, '\n> ') + (c.title ? '\n>\n> — ' + c.title : '') : '';
    return ''; // thoughts, reasoning_recap, browsing displays, system context: skipped
  }

  function gptConvert(convo, opts) {
    var nodes = convo.mapping || {};
    var id = convo.current_node;
    if (!id || !nodes[id]) {
      // fall back to the deepest leaf
      var keys = Object.keys(nodes);
      id = keys.filter(function (k) { return !(nodes[k].children || []).length; }).pop();
    }
    var chain = [], guard = 0;
    while (id && nodes[id] && guard++ < 100000) {
      var m = nodes[id].message;
      if (m) chain.push(m);
      id = nodes[id].parent;
    }
    chain.reverse();
    var out = [];
    chain.forEach(function (m) {
      var role = m.author && m.author.role;
      var meta = m.metadata || {};
      if (meta.is_visually_hidden_from_conversation) return;
      if (role === 'system') return;
      if (role === 'tool' && !opts.includeTools) return;
      var text = clean(gptMessageText(m));
      if (!text.trim()) return;
      var who = role === 'user' ? 'You' : role === 'tool' ? 'Tool' : 'ChatGPT';
      var last = out[out.length - 1];
      if (last && last.who === who) last.text += '\n\n' + text;
      else out.push({ who: who, text: text });
    });
    var cid = convo.conversation_id || convo.id || '';
    return {
      title: convo.title || 'Untitled chat',
      source: 'ChatGPT',
      created: iso(convo.create_time),
      updated: iso(convo.update_time),
      url: cid ? 'https://chatgpt.com/c/' + cid : '',
      turns: out
    };
  }

  // ---------- Claude ----------
  function isClaude(arr) { return Array.isArray(arr) && arr.length && arr[0] && Array.isArray(arr[0].chat_messages); }

  function claudeMessageText(m, opts) {
    var parts = [];
    if (Array.isArray(m.content) && m.content.length) {
      m.content.forEach(function (b) {
        if (!b) return;
        if (b.type === 'text' && b.text) parts.push(b.text);
        else if (b.type === 'thinking' && opts.includeThinking && b.thinking) parts.push('> **Thinking**\n> ' + String(b.thinking).replace(/\n/g, '\n> '));
        else if (b.type === 'tool_use' && opts.includeTools) parts.push(fence(JSON.stringify(b.input || {}, null, 2), 'json'));
      });
    } else if (m.text) {
      parts.push(m.text);
    }
    var files = [];
    (m.attachments || []).forEach(function (a) { if (a && a.file_name) files.push(a.file_name); });
    (m.files || []).forEach(function (f) { if (f && f.file_name && files.indexOf(f.file_name) === -1) files.push(f.file_name); });
    if (files.length) parts.push('*Attached: ' + files.join(', ') + '*');
    return parts.join('\n\n');
  }

  function claudeConvert(convo, opts) {
    var msgs = (convo.chat_messages || []).slice();
    var out = [];
    msgs.forEach(function (m) {
      var text = clean(claudeMessageText(m, opts));
      if (!text.trim()) return;
      var who = m.sender === 'human' ? 'You' : 'Claude';
      var last = out[out.length - 1];
      if (last && last.who === who) last.text += '\n\n' + text;
      else out.push({ who: who, text: text });
    });
    return {
      title: convo.name || 'Untitled chat',
      source: 'Claude',
      created: iso(convo.created_at),
      updated: iso(convo.updated_at),
      url: convo.uuid ? 'https://claude.ai/chat/' + convo.uuid : '',
      turns: out
    };
  }


  // ---------- Gemini (Google Takeout, My Activity > Gemini Apps, JSON format) ----------
  // One Takeout entry is one turn: the prompt is in `title` after a language-specific
  // prefix ("Prompted " in English), the reply is HTML in safeHtmlItem[].html.
  function isGeminiEntry(e) {
    if (!e || typeof e !== 'object') return false;
    if (Array.isArray(e.safeHtmlItem)) return true;
    var h = String(e.header || '') + ' ' + (e.products || []).join(' ');
    return /gemini|bard/i.test(h) && typeof e.title === 'string';
  }
  function isGemini(arr) {
    if (!Array.isArray(arr) || !arr.length) return false;
    var n = 0, m = Math.min(arr.length, 50);
    for (var i = 0; i < m; i++) if (isGeminiEntry(arr[i])) n++;
    return n > 0 && n >= m / 2;
  }

  // Finds the prompt prefix: "Prompted " in English, otherwise the text before ": "
  // that most reply-bearing entries share (for example "Eingegebener Prompt: ").
  function geminiPrefix(arr) {
    var counts = {}, total = 0;
    arr.forEach(function (e) {
      if (!e || !Array.isArray(e.safeHtmlItem) || typeof e.title !== 'string') return;
      total++;
      if (/^Prompted /.test(e.title)) { counts['Prompted '] = (counts['Prompted '] || 0) + 1; return; }
      var i = e.title.indexOf(': ');
      if (i > 0 && i < 40) { var k = e.title.slice(0, i + 2); counts[k] = (counts[k] || 0) + 1; }
    });
    var best = null, bn = 0;
    Object.keys(counts).forEach(function (k) { if (counts[k] > bn) { best = k; bn = counts[k]; } });
    return best && bn >= Math.max(1, total * 0.5) ? best : null;
  }

  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
  function decodeEntities(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, function (m, k) {
      if (k[0] === '#') { var n = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); return isNaN(n) ? m : String.fromCodePoint(n); }
      return ENT.hasOwnProperty(k.toLowerCase()) ? ENT[k.toLowerCase()] : m;
    });
  }

  // HTML to Markdown for Gemini replies. Uses the browser's DOMParser when there is one.
  function htmlToMarkdown(html, Parser) {
    Parser = Parser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
    if (!Parser) return decodeEntities(String(html).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d)>/gi, '\n\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
    var doc = new Parser().parseFromString('<body>' + html + '</body>', 'text/html');
    function inline(node) {
      var out = '';
      node.childNodes.forEach(function (c) {
        if (c.nodeType === 3) { out += c.nodeValue.replace(/\s+/g, ' '); return; }
        if (c.nodeType !== 1) return;
        var t = c.tagName.toLowerCase(), inner;
        if (t === 'br') out += '  \n';
        else if (t === 'strong' || t === 'b') { inner = inline(c).trim(); if (inner) out += '**' + inner + '**'; }
        else if (t === 'em' || t === 'i') { inner = inline(c).trim(); if (inner) out += '*' + inner + '*'; }
        else if (t === 'code') out += '`' + c.textContent + '`';
        else if (t === 'a') { inner = inline(c).trim(); var href = c.getAttribute('href'); out += href && /^https?:/i.test(href) ? '[' + (inner || href) + '](' + href + ')' : inner; }
        else if (t === 'img') { var alt = c.getAttribute('alt'); out += '*[image' + (alt ? ': ' + alt : '') + ']*'; }
        else out += inline(c);
      });
      return out;
    }
    function list(el, ordered, depth) {
      var lines = [], n = 1;
      el.childNodes.forEach(function (li) {
        if (li.nodeType !== 1 || li.tagName.toLowerCase() !== 'li') return;
        var pad = new Array(depth + 1).join('   ');
        var mark = ordered ? (n++) + '. ' : '- ';
        var text = '', subs = [];
        li.childNodes.forEach(function (c) {
          var t = c.nodeType === 1 ? c.tagName.toLowerCase() : '';
          if (t === 'ul' || t === 'ol') subs.push(list(c, t === 'ol', depth + 1));
          else if (t === 'p') text += (text ? ' ' : '') + inline(c).trim();
          else if (c.nodeType === 3 || c.nodeType === 1) { var w = c.nodeType === 3 ? c.nodeValue.replace(/\s+/g, ' ') : inline({ childNodes: [c] }); text += w; }
        });
        lines.push(pad + mark + text.trim());
        subs.forEach(function (s) { lines.push(s); });
      });
      return lines.join('\n');
    }
    function table(el) {
      var rows = [];
      el.querySelectorAll('tr').forEach(function (tr) {
        var cells = [];
        tr.childNodes.forEach(function (td) { if (td.nodeType === 1 && /^t[dh]$/i.test(td.tagName)) cells.push(inline(td).trim().replace(/\|/g, '\\|')); });
        if (cells.length) rows.push(cells);
      });
      if (!rows.length) return '';
      var w = Math.max.apply(null, rows.map(function (r) { return r.length; }));
      rows = rows.map(function (r) { while (r.length < w) r.push(''); return r; });
      var out = ['| ' + rows[0].join(' | ') + ' |', '|' + new Array(w + 1).join(' --- |')];
      rows.slice(1).forEach(function (r) { out.push('| ' + r.join(' | ') + ' |'); });
      return out.join('\n');
    }
    function blocks(node) {
      var out = [], buf = '';
      function flush() { if (buf.trim()) out.push(buf.trim()); buf = ''; }
      node.childNodes.forEach(function (c) {
        if (c.nodeType === 3) { buf += c.nodeValue.replace(/\s+/g, ' '); return; }
        if (c.nodeType !== 1) return;
        var t = c.tagName.toLowerCase();
        var m = /^h([1-6])$/.exec(t);
        if (m) { flush(); out.push(new Array(+m[1] + 2 > 6 ? 7 : +m[1] + 2).join('#') + ' ' + inline(c).trim()); }
        else if (t === 'p') { flush(); var p = inline(c).trim(); if (p) out.push(p); }
        else if (t === 'pre') {
          flush();
          var code = c.querySelector('code'), lang = '';
          var cls = (code && code.getAttribute('class')) || c.getAttribute('class') || '';
          var lm = /language-([\w+#-]+)/.exec(cls); if (lm) lang = lm[1];
          out.push(fence((code || c).textContent, lang));
        }
        else if (t === 'ul' || t === 'ol') { flush(); out.push(list(c, t === 'ol', 0)); }
        else if (t === 'table') { flush(); var tb = table(c); if (tb) out.push(tb); }
        else if (t === 'blockquote') { flush(); out.push(blocks(c).split('\n').map(function (l) { return '> ' + l; }).join('\n')); }
        else if (t === 'hr') { flush(); out.push('---'); }
        else if (t === 'div' || t === 'section' || t === 'article') { flush(); var b = blocks(c); if (b) out.push(b); }
        else if (t === 'br') buf += '\n';
        else buf += inline({ childNodes: [c] });
      });
      flush();
      return out.join('\n\n');
    }
    return blocks(doc.body).replace(/\n{3,}/g, '\n\n').trim();
  }

  function geminiChatId(e) {
    var urls = [];
    if (e.titleUrl) urls.push(e.titleUrl);
    (e.details || []).forEach(function (d) { if (d && d.url) urls.push(d.url); });
    for (var i = 0; i < urls.length; i++) {
      var m = /gemini\.google\.com\/(?:u\/\d+\/)?app\/([A-Za-z0-9_-]+)/.exec(urls[i]);
      if (m) return m[1];
    }
    return '';
  }

  // Groups turns into chats by the chat link when Takeout includes it, otherwise by day.
  function geminiGroups(arr, opts) {
    var prefix = geminiPrefix(arr);
    var groups = {}, order = [];
    arr.forEach(function (e) {
      if (!e || typeof e.title !== 'string') return;
      var hasReply = Array.isArray(e.safeHtmlItem) && e.safeHtmlItem.length;
      var prompted = prefix && e.title.indexOf(prefix) === 0;
      if (!hasReply && !prompted) return; // "Used Gemini Apps", feedback, Canvas records
      var prompt = prompted ? e.title.slice(prefix.length) : e.title;
      var reply = (e.safeHtmlItem || []).map(function (h) { return htmlToMarkdown(h && h.html || '', opts.Parser); }).filter(Boolean).join('\n\n');
      var files = [];
      (e.attachedFiles || []).forEach(function (f) { if (f) files.push(typeof f === 'string' ? f : f.name || ''); });
      if (e.imageFile) files.push(e.imageFile);
      files = files.filter(Boolean);
      var t = iso(e.time);
      var id = geminiChatId(e);
      var key = id || ('day:' + (t ? t.slice(0, 10) : 'undated'));
      if (!groups[key]) { groups[key] = { id: id, day: t ? t.slice(0, 10) : '', items: [] }; order.push(key); }
      groups[key].items.push({ time: t, prompt: clean(decodeEntities(prompt)).trim(), reply: clean(reply).trim(), files: files });
    });
    return order.map(function (k) { return groups[k]; });
  }

  function geminiConvert(g) {
    var items = g.items.slice().sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });
    var turns = [];
    items.forEach(function (it) {
      var p = it.prompt;
      if (it.files.length) p += (p ? '\n\n' : '') + '*Attached: ' + it.files.join(', ') + '*';
      if (p) turns.push({ who: 'You', text: p });
      if (it.reply) turns.push({ who: 'Gemini', text: it.reply });
    });
    var first = items[0] || {};
    var title = (first.prompt || 'Gemini chat').replace(/\s+/g, ' ').slice(0, 70);
    if (!g.id && g.day) title = 'Gemini ' + g.day + ': ' + title;
    return {
      title: title,
      source: 'Gemini',
      created: first.time || '',
      updated: (items[items.length - 1] || {}).time || '',
      url: g.id ? 'https://gemini.google.com/app/' + g.id : '',
      turns: turns
    };
  }

  // ---------- Markdown ----------
  function toMarkdown(c, opts) {
    var lines = [];
    if (opts.frontmatter !== false) {
      lines.push('---', 'title: ' + yamlStr(c.title), 'source: ' + c.source);
      if (c.created) lines.push('created: ' + c.created);
      if (c.updated) lines.push('updated: ' + c.updated);
      if (c.url) lines.push('url: ' + c.url);
      lines.push('---', '');
    }
    lines.push('# ' + c.title.replace(/\n/g, ' '), '');
    c.turns.forEach(function (t) { lines.push('## ' + t.who, '', t.text.trim(), ''); });
    return lines.join('\n');
  }

  function detect(arr) {
    if (isChatGPT(arr)) return 'chatgpt';
    if (isClaude(arr)) return 'claude';
    if (isGemini(arr)) return 'gemini';
    return null;
  }

  function convertAll(arr, opts) {
    opts = opts || {};
    var kind = detect(arr);
    if (!kind) throw new Error('This does not look like a ChatGPT or Claude conversations.json file, or a Gemini MyActivity.json file.');
    var fn = kind === 'chatgpt' ? gptConvert : kind === 'claude' ? claudeConvert : geminiConvert;
    var items = kind === 'gemini' ? geminiGroups(arr, opts) : arr;
    var used = {};
    var files = [];
    items.forEach(function (convo) {
      var c;
      try { c = fn(convo, opts); } catch (e) { return; }
      if (!c.turns.length) return;
      var date = (c.created || c.updated || '').slice(0, 10);
      var base = (opts.datePrefix && date ? date + ' ' : '') + slug(c.title);
      var name = base, n = 2;
      while (used[name.toLowerCase()]) name = base + ' (' + (n++) + ')';
      used[name.toLowerCase()] = 1;
      files.push({ name: name + '.md', title: c.title, date: date, turns: c.turns.length, text: toMarkdown(c, opts) });
    });
    return { kind: kind, files: files };
  }

  // ---------- ZIP (read: stored + deflate via DecompressionStream; write: stored) ----------
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(buf) { var c = 0xffffffff; for (var i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

  function makeZip(files) {
    var enc = new TextEncoder();
    var chunks = [], central = [], offset = 0;
    var now = new Date();
    var dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    var dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      chunks.push(new Uint8Array(h.buffer), name, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
      c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var csize = central.reduce(function (a, b) { return a + b.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, csize, true); e.setUint32(16, offset, true);
    return new Blob(chunks.concat(central, [new Uint8Array(e.buffer)]), { type: 'application/zip' });
  }

  async function inflateRaw(bytes) {
    var ds = new DecompressionStream('deflate-raw');
    var out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  }

  // Returns the text of every conversations*.json inside a zip.
  async function readZipConversations(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf);
    var eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) { if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new Error('That ZIP could not be read.');
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true);
    var dec = new TextDecoder(), found = [];
    for (var k = 0; k < count; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      var nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      var lho = dv.getUint32(p + 42, true);
      var name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      var isConvo = /(^|\/)conversations(-\d+)?\.json$/i.test(name);
      var isGem = /(gemini|bard)[^\/]*\/My ?Activity\.json$/i.test(name);
      if (!isConvo && !isGem) continue;
      if (csize === 0xffffffff) throw new Error('This export is too large to unzip here. Unzip it first and choose conversations.json (or MyActivity.json for Gemini).');
      var start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      var raw = u8.subarray(start, start + csize);
      var data = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : null;
      if (!data) throw new Error('This ZIP uses a compression method the converter cannot read. Unzip it first.');
      found.push({ name: name, text: dec.decode(data) });
    }
    found.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    return found;
  }

  var api = { convertAll: convertAll, detect: detect, toMarkdown: toMarkdown, htmlToMarkdown: htmlToMarkdown, makeZip: makeZip, readZipConversations: readZipConversations, crc32: crc32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FerryConvert = api;
})(this);
