import { table } from '../../core/plain-map.mjs';
import { statementsOf } from './quoted-messages.mjs';

const LONGEST_VALUE = 2000;
const DEEPEST = 2;
const PAD = '\u0001';
const RESULT = '\u0002';

const words = (list) => new Set(list.split(' '));
const unpadded = (s) => s.replaceAll(PAD, '');

const SHARED_FOLDER_RE = /(?:^|[\s'"=:])(?:\/(?:private\/)?(?:var\/)?tmp\/|\/dev\/shm\/|~\/\.cache\/|\$\{?TMPDIR)/i;
const INSTALLED_RE = /^(?:\/(?:usr|bin|sbin|opt|Applications|Library|snap|nix\/store|home\/linuxbrew\/\.linuxbrew|mnt\/[a-z]\/(?:Program Files(?: \(x86\))?|Windows))\/|[A-Za-z]:[\\/](?:Program Files(?: \(x86\))?|Windows)[\\/])/;
const EXISTING_RE = /^\$\{?(?:EDITOR|VISUAL|PAGER|GIT_EDITOR|GIT_PAGER)\}?$/;
const PLACEHOLDER_RE = /^(?:%[A-Za-z%]|\$[@*1-9]|\$\{?(?:LOCAL|REMOTE|MERGED|BASE)\}?|\{\}|-|--|\/dev\/(?:null|stdin|stdout))$/;
const FLAG_RE = /^-{1,2}[A-Za-z0-9][\w.-]{0,60}(?:=[\w.,:+@%]{0,100})?$/;
const SIMPLE_RE = /^[\w.,:=+@%^-]{1,100}$/;
const HOST_RE = /@|:\d{2,5}$/;
const FILE_RE = /^(?:~\/|\/|\.\/)?[\w.@+-]{1,60}(?:\/[\w.@+-]{1,60}){0,12}$/;
const RISKY_FLAG_RE = /exec|eval|command|cmd|rcfile|plug|require|import|script|shell|pager|editor|hook|config|filter|engine|provider|preload|expression|load/i;
const REMOTE_RE = /::|:\/\/|^[\w.-]+@[\w.-]+:/;
const STEERING_NAME_RE = /[A-Z]|_proxy$|^npm_/;
const DISPLAY_NAMES = words('LESS LESSCHARSET LANG LC_ALL LC_CTYPE TERM NO_COLOR FORCE_COLOR CLICOLOR CLICOLOR_FORCE COLUMNS MANWIDTH MAN_KEEP_FORMATTING GROFF_NO_SGR BAT_THEME BAT_STYLE DELTA_FEATURES');

const LEADS = words('! command exec time if then else elif');
const HARMLESS = words('echo printf test [ [[ true false : cd pwd sleep date basename dirname exit return shift whoami hostname uname fi seq tput clear');
const SHELLS = words('sh bash zsh dash');
const VIEWERS = words('gitk tig lazygit gitui git-gui gitg gitx qgit smerge stree gitkraken pbcopy xclip xsel wl-copy clip');
const VI = words('vi vim nvim view vimdiff nvimdiff gvim mvim gview nvim-qt neovide');
const EMACS = words('emacs emacsclient');
const EDITORS = words('nano pico micro code code-insiders codium vscodium cursor windsurf zed zeditor subl sublime_text atom mate hx helix kak gedit gnome-text-editor geany joe jed ne mcedit notepad notepad++ mousepad xed pluma bbedit nova idea pycharm webstorm goland rubymine phpstorm clion rider fleet lapce');
const RUNNERS = words([
  'bash sh zsh dash ash ksh mksh yash csh tcsh fish nu elvish xonsh busybox toybox pwsh powershell cmd python python2 python3 pypy pypy3 ipython node nodejs deno bun tsx ts-node esno zx vite-node coffee ruby irb perl raku php lua luajit',
  'tclsh wish expect guile racket julia r rscript octave gnuplot swipl sbcl clisp ecl scheme gosh bb clj lein ghc runghc runhaskell ocaml ocamlrun erl escript elixir iex mix java javaw jshell groovy scala kotlin dotnet mono wine go gcc cc clang tcc',
  'cargo rustc swift zig nim crystal dart osascript wscript cscript mshta rundll32 regsvr32 msiexec wsl open xdg-open start explorer make gmake cmake ninja just task rake ant mvn gradle bazel tox nox invoke fab nodemon entr watchexec foreman honcho',
  'npm npx pnpm pnpx yarn bunx corepack volta uv uvx pip pip3 pipx poetry hatch pdm rye conda mamba gem bundle composer brew apt apt-get dnf yum pacman apk snap flatpak nix nix-shell nix-env guix asdf mise rtx direnv dotenv dotenvx cross-env',
  'docker podman nerdctl kubectl helm vagrant limactl multipass ansible ansible-playbook ssh sshpass scp sftp rsync ftp tftp telnet mosh nc ncat netcat socat curl wget aria2c http https xh lynx w3m links',
  'env xargs parallel sem find fd eval exec source nohup setsid nice ionice chrt taskset timeout watch time stdbuf unbuffer rlwrap strace ltrace valgrind perf gdb lldb rr script asciinema screen tmux zellij byobu dtach xterm rxvt urxvt',
  'kitty alacritty wezterm foot konsole gnome-terminal terminator tilix xfce4-terminal wt xvfb-run dbus-run-session dbus-launch sudo doas su pkexec runuser chroot unshare nsenter firejail bwrap proot fakeroot systemd-run at batch crontab',
  'launchctl systemctl flock hyperfine tee dd ed ex awk gawk mawk nawk sed psql mysql sqlite3 redis-cli mongo mongosh doppler chamber aws-vault envchain infisical teller openssl',
].join(' '));

const FILTERS = table({
  cat: null, tac: null, head: null, tail: null, wc: null, nl: null, cut: null, tr: null, col: null, colrm: null, column: null, rev: null, paste: null, join: null, comm: null,
  fold: null, fmt: null, expand: null, unexpand: null, strings: null, jq: null, grep: null, egrep: null, fgrep: null, colordiff: null, 'diff-highlight': null,
  'diff-so-fancy': null, more: null, most: null, moar: null, moor: null, lv: null, ov: null, cdiff: null, difft: null, nvimpager: null,
  iconv: /^(?:-o|--output)/,
  ansifilter: /^(?:-o|--output)/,
  'source-highlight': /^(?:-o|--output)/,
  sort: /^(?:-\w*[oT]|--(?:output|compress-program|temporary-directory|files0-from))/,
  rg: /^--(?:pre|hostname-bin)/,
  ag: /^--pager/,
  ack: /^--(?:pager|ackrc)/,
  ydiff: /^(?:-p|--pager)/,
  pygmentize: /^-\w*[xo]/,
  highlight: /^(?:-o|--(?:plug|config|syntax-file|output))/,
});

const GIT_READS = words('add am apply blame branch cat-file checkout cherry cherry-pick clean commit count-objects describe diff diff-files diff-index diff-tree difftool fetch for-each-ref format-patch fsck gc grep hash-object help log ls-files ls-remote ls-tree merge merge-base mergetool mv name-rev notes prune pull push range-diff rebase reflog remote reset restore rev-list rev-parse revert rm shortlog show show-branch show-ref stash status submodule switch symbolic-ref tag update-index update-ref var verify-commit verify-tag version whatchanged worktree write-tree lfs flow gui citool daemon');
const GIT_RISKY_RE = /^--(?:exec|upload-pack|receive-pack|extcmd|open-files-in-pager|template|exec-path|config-env|access-hook)(?:=|$)/;
const GIT_LEADING_RE = /^(?:-P|--no-pager|-p|--paginate|--no-optional-locks|--literal-pathspecs|--no-replace-objects|--bare)$/;
const GIT_SHOW_SETTING_RE = /^(?:color|advice|log|status|column|user)\.[\w.-]{1,60}=[\w ,.@-]{0,80}$/i;
const GIT_CONFIG_READ_RE = /^(?:--(?:get|get-all|get-regexp|get-urlmatch|list|name-only|show-origin|show-scope|global|local|system|worktree|includes|null|bool|int|path)|-[lz])$/;
const FORGE_VERBS = table({
  gh: { pr: words('create view list status checkout diff checks comment ready merge close reopen'), issue: words('create view list status comment close reopen'), repo: words('view list'), run: words('list view watch'), browse: null, auth: words('git-credential status') },
  glab: { mr: words('create view list status checkout diff approve merge'), issue: words('create view list'), repo: words('view list'), ci: words('list view status'), auth: words('git-credential status') },
});

const LESS_VALUE_FLAGS = 'bDhjpPxyz#"';
const LESS_LONG_RE = /^--(?:log-file|lesskey|tag)/i;
const LESS_JUMP_RE = /^\+{1,2}(?:[FGg]|\d{1,9}[gGp%]?|[/?][^!|\\]*)$/;
const LESS_HELPER_RE = /^(?:[\w-]*less(?:pipe|open|close|filter)[\w.-]*|batpipe|pygmentize|highlight|source-highlight[\w.-]*|src-hilite-lesspipe\.sh)$/;
const VI_FLAG_RE = /^(?:-[bdfgHlmMnNopORvyZ\d]{1,12}|--(?:clean|noplugin|nofork|not-a-term))$/;
const VI_OPTION_RE = /^(?:no)?(?:spell|spelllang|tw|textwidth|cc|colorcolumn|ft|filetype|syntax|nu|number|rnu|relativenumber|list|mod|modified|mouse|wrap|lbr|linebreak|ts|tabstop|sw|shiftwidth|sts|softtabstop|et|expandtab|bg|background|ro|readonly|ma|modifiable|ic|ignorecase|scs|smartcase|hls|hlsearch|cul|cursorline|ls|laststatus|fen|foldenable|so|scrolloff|ru|ruler|sc|showcmd|bt|buftype|bh|bufhidden|stal|showtabline|tgc|termguicolors|ai|autoindent|si|smartindent|fo|formatoptions)(?:[+^-]?=[\w.,:]{0,60}|[!?&])?$|^no(?:ml|modeline)$/;
const VI_COMMAND_RE = /^(?:startinsert!?|syn(?:tax)? (?:on|off|enable)|\$|\d{1,9}|Man!?|MANPAGER|noh(?:lsearch)?|redraw!?|filetype (?:plugin )?(?:indent )?(?:on|off)|normal!? [gG$0^AIOoL]{1,4})$/;
const EMACS_FLAG_RE = /^(?:-(?:nw|t|c|n|q|u|Q|tty|nc)|--(?:no-wait|create-frame|tty|no-splash|quiet|no-window-system|suppress-output|no-init-file|quick|reuse-frame))$/;
const CODE_RISK_RE = /extension|tunnel|serve|user-data|server/i;
const CREDENTIAL_WORD_RE = /^(?:git-)?credential(?:-helper|s)?$|^git-helper$/;

const COMMAND_SUBSTITUTION_RE = /(?<!\\)\$\(([^()`\n\\]{1,200})\)/g;
const DEFAULT_RE = /(?<!\\)\$\{(\w{1,64}):?-([\w./@^~-]{0,64})\}/g;

function queryResult(inner) {
  const q = inner.trim().replace(/\s+/g, ' ').replace(/ 2>\s?\/dev\/null$/, '');
  const found = /^(?:which|command -v|type -P) ([\w.+-]{1,40})$/.exec(q);
  if (found) return found[1];
  if (/^brew --prefix(?: [\w@.+-]{1,40})?$/.test(q)) return '/opt';
  if (/^(?:pwd(?: -P)?|git rev-parse --show-toplevel)$/.test(q)) return '.';
  if (!/^(?:git|gh auth token|glab auth token|date|whoami|hostname|uname|basename|dirname)\b/.test(q)) return null;
  return /^(?:gh|glab) auth token$/.test(q) || follows(q, 1) ? `HEAD${RESULT}` : null;
}

function folded(text) {
  let s = text;
  const same = (whole, result) => (result === null || result.length > whole.length ? whole : result + PAD.repeat(whole.length - result.length));
  if (s.includes('${')) s = s.replace(DEFAULT_RE, (m, name, word) => same(m, EXISTING_RE.test(`$${name}`) ? word : `$${name}`));
  for (let i = 0; i < 3 && s.includes('$('); i++) {
    const next = s.replace(COMMAND_SUBSTITUTION_RE, (m, inner) => same(m, queryResult(unpadded(inner))));
    if (next === s) break;
    s = next;
  }
  return s;
}

function readable(value) {
  if (value.length > LONGEST_VALUE || /[\u0000\u0003-\u0008\u000b-\u001f\u007f]/.test(value)) return null;
  const text = unpadded(folded(value)).trim();
  return SHARED_FOLDER_RE.test(text) ? null : text;
}

function programName(word) {
  const v = word.value;
  if (EXISTING_RE.test(v)) return '';
  if (word.expands || v.includes(RESULT)) return null;
  if (!/[\\/]/.test(v)) return /^[\w.+[:-]{1,64}$/.test(v) ? v.replace(/\.exe$/i, '') : null;
  if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(v) || !INSTALLED_RE.test(v)) return null;
  return v.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '');
}

const plainFlag = (v) => FLAG_RE.test(v) && (/^-{1,2}no(?:[-A-Z]|plugin)/.test(v) || !RISKY_FLAG_RE.test(v.split('=')[0]));

function plainArguments(args) {
  for (let i = 0; i < args.length; i++) {
    const v = args[i].value;
    if (PLACEHOLDER_RE.test(v) || plainFlag(v) || /^\d{1,9}$/.test(v)) continue;
    if (FLAG_RE.test(v) && args[i + 1]?.value === '/dev/null') i++;
    else if (/^-{1,2}[\w-]{1,60}=\/dev\/null$/.test(v)) continue;
    else if (!SIMPLE_RE.test(v) || v.startsWith('-') || HOST_RE.test(v)) return false;
  }
  return true;
}

function lessArguments(args) {
  for (const { value: v } of args) {
    if (/[\u0000-\u001f]/.test(v)) return false;
    if (v.startsWith('+')) {
      if (!LESS_JUMP_RE.test(v)) return false;
    } else if (v.startsWith('--')) {
      if (LESS_LONG_RE.test(v)) return false;
    } else if (v.startsWith('-')) {
      for (let k = 1; k < v.length && !LESS_VALUE_FLAGS.includes(v[k]); k++) if (/[oOkTt]/.test(v[k])) return false;
    } else if (!PLACEHOLDER_RE.test(v) && !FILE_RE.test(v)) return false;
  }
  return true;
}

function ownPager(args, depth, refused) {
  for (let i = 0; i < args.length; i++) {
    const v = args[i].value;
    if (refused.test(v)) return false;
    const pager = v === '--pager' ? args[++i]?.value ?? '' : v.startsWith('--pager=') ? v.slice(8) : null;
    if (pager && !/^(?:never|auto|always)$/.test(pager) && !follows(pager, depth + 1)) return false;
  }
  return true;
}

function sedPart(s, from, delimiter) {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === delimiter) return i;
  }
  return -1;
}

function harmlessSed(s) {
  if (/\bexec\b/.test(s)) return false;
  let i = 0;
  const address = () => {
    if (s[i] === '/' || s[i] === '\\') {
      const open = s[i] === '/' ? i : i + 1;
      const end = sedPart(s, open + 1, s[open]);
      if (end < 0) return false;
      i = end + 1;
      while (/[IM]/.test(s[i] ?? '')) i++;
    } else while (/[\d$+~]/.test(s[i] ?? '')) i++;
    return true;
  };
  while (i < s.length) {
    while (/[\s;{}]/.test(s[i] ?? '')) i++;
    if (i >= s.length) return true;
    if (!address()) return false;
    if (s[i] === ',') {
      i++;
      if (!address()) return false;
    }
    while (/[\s!{]/.test(s[i] ?? '')) i++;
    const c = s[i++];
    if (c === undefined) return true;
    if (c === 's' || c === 'y') {
      const middle = sedPart(s, i + 1, s[i]);
      const end = middle < 0 ? -1 : sedPart(s, middle + 1, s[i]);
      if (end < 0) return false;
      i = end + 1;
      while (/[gpiIm\d]/.test(s[i] ?? '')) i++;
      if (i < s.length && !/[\s;}]/.test(s[i])) return false;
    } else if (/[dDpPhHgGxnN=lqQ]/.test(c)) while (/\d/.test(s[i] ?? '')) i++;
    else if (!/[;}]/.test(c)) return false;
  }
  return true;
}

function sedArguments(args) {
  let given = false;
  let inPlace = false;
  const operands = [];
  for (let i = 0; i < args.length; i++) {
    const v = args[i].value;
    const attached = /^(?:-[nErusz]*e|--expression=)/.exec(v)?.[0];
    if (attached) {
      given = true;
      if (!harmlessSed(v.length > attached.length ? v.slice(attached.length) : args[++i]?.value ?? '')) return false;
    } else if (/^(?:-[nErusz]*i[\w.~]{0,8}|--in-place(?:=[\w.~]{1,8})?)$/.test(v)) {
      inPlace = true;
      if (v.endsWith('i') && args[i + 1]?.value === '') i++;
    } else if (/^(?:-[nErusz]+|--(?:quiet|silent|posix|regexp-extended|unbuffered|separate|null-data))$/.test(v)) continue;
    else if (v.startsWith('-') && v.length > 1) return false;
    else operands.push(v);
  }
  if (!given && !harmlessSed(operands.shift() ?? 'e')) return false;
  return operands.every((v) => PLACEHOLDER_RE.test(v) || (!inPlace && FILE_RE.test(v)));
}

function awkArguments(args) {
  let i = 0;
  for (; i < args.length && args[i].value.startsWith('-') && args[i].value.length > 1; i++) {
    const v = args[i].value;
    if (v === '-F' || v === '-v') i++;
    else if (!/^-(?:F.|v\w)/.test(v)) return false;
  }
  const program = args[i]?.value ?? 'system';
  return !/system|getline|[|@]/.test(program) && !(program.includes('>') && /print/.test(program)) && args.slice(i + 1).every((w) => PLACEHOLDER_RE.test(w.value) || FILE_RE.test(w.value));
}

function viCommand(text) {
  return text.split('|').every((part) => {
    const c = part.trim();
    const set = /^(?:set|setl|setlocal|se) /.exec(c);
    return set ? c.slice(set[0].length).trim().split(/ +/).every((o) => VI_OPTION_RE.test(o)) : VI_COMMAND_RE.test(c);
  });
}

function viArguments(args) {
  for (let i = 0; i < args.length; i++) {
    const v = args[i].value;
    if (v === '-c' || v === '--cmd') {
      if (!viCommand(args[++i]?.value ?? 'x')) return false;
    } else if (v.startsWith('+')) {
      if (v.length > 1 && !viCommand(v.slice(1))) return false;
    } else if (v === '-u') {
      if (!/^(?:NONE|NORC|DEFAULTS)$/.test(args[++i]?.value ?? '')) return false;
    } else if (!VI_FLAG_RE.test(v) && !openable(args[i])) return false;
  }
  return true;
}

const openable = (w) => w.value === '' || PLACEHOLDER_RE.test(w.value) || (!w.value.startsWith('-') && (w.value.includes(RESULT) || FILE_RE.test(w.value)));
const isEditor = (name) => VI.has(name) || EMACS.has(name) || EDITORS.has(name);

function emacsArguments(args) {
  for (let i = 0; i < args.length; i++) {
    const v = args[i].value;
    const other = v === '-a' || v === '--alternate-editor' ? args[++i]?.value ?? 'x' : v.startsWith('--alternate-editor=') ? v.slice(19) : null;
    if (other !== null) {
      if (other && !isEditor(other)) return false;
    } else if (/^-(?:s|-socket-name)$/.test(v)) {
      if (!SIMPLE_RE.test(args[++i]?.value ?? '')) return false;
    } else if (!EMACS_FLAG_RE.test(v) && !/^\+\d{1,9}$/.test(v) && !openable(args[i])) return false;
  }
  return true;
}

function editorArguments(name, args) {
  if (VI.has(name)) return viArguments(args);
  if (EMACS.has(name)) return emacsArguments(args);
  return args.every((w) => openable(w) || (plainFlag(w.value) && (/^--disable-/.test(w.value) || !CODE_RISK_RE.test(w.value))));
}

function gitArguments(args) {
  let i = 0;
  for (; i < args.length && args[i].value.startsWith('-'); i++) {
    const v = args[i].value;
    if (v === '-C') i++;
    else if (v === '-c') {
      if (!GIT_SHOW_SETTING_RE.test(args[++i]?.value ?? '')) return false;
    } else if (!GIT_LEADING_RE.test(v)) return false;
  }
  if (i >= args.length) return true;
  const sub = args[i].value;
  const rest = args.slice(i + 1).map((w) => w.value);
  if (args[i].expands || rest.some((v) => GIT_RISKY_RE.test(v) || (REMOTE_RE.test(v) && !/\s/.test(v)))) return false;
  if (sub === 'config') return rest.every((v) => !v.startsWith('-') || GIT_CONFIG_READ_RE.test(v)) && rest.filter((v) => !v.startsWith('-')).length <= 1;
  if (!GIT_READS.has(sub)) return false;
  if (sub === 'submodule') return !rest.includes('foreach') && !rest.includes('add');
  if (sub === 'remote') return !/^(?:add|set-url)$/.test(rest[0] ?? '');
  if (sub === 'rebase' || sub === 'difftool') return !rest.some((v) => /^-(?!-)\w*x/.test(v));
  if (sub === 'grep') return !rest.some((v) => /^-(?!-)\w*O/.test(v));
  return true;
}

function forgeArguments(name, args) {
  const named = args.map((w) => w.value).filter((v) => !v.startsWith('-'));
  const nouns = FORGE_VERBS[name];
  if (!Object.hasOwn(nouns, named[0] ?? '')) return false;
  const verbs = nouns[named[0]];
  return !args.some((w) => /^--(?:exec|hostname|editor)/.test(w.value)) && (!verbs || verbs.has(named[1] ?? ''));
}

function passedOn(args) {
  let i = 0;
  for (; i < args.length; i++) {
    const v = args[i].value;
    if (/^-(?:[0rtxpo]+|[nPLsEId]\S+)$|^--(?:null|no-run-if-empty|verbose|exit|max-(?:args|procs|lines|chars)=\d+|replace(?:=\S+)?)$/.test(v)) continue;
    if (/^-[0rtxpo]*[nPLsEId]$|^--(?:max-(?:args|procs|lines)|delimiter)$/.test(v)) i++;
    else if (v.startsWith('-')) return null;
    else break;
  }
  return args.slice(i);
}

function shellScript(args) {
  const at = args.findIndex((w) => /^-[eux]*c$/.test(w.value));
  if (at < 0 || args.slice(0, at).some((w) => !/^-[eux]+$/.test(w.value))) return null;
  return args.slice(at + 2).every((w) => PLACEHOLDER_RE.test(w.value) || SIMPLE_RE.test(w.value)) ? args[at + 1]?.value ?? null : null;
}

function everydayCommand([head, ...args], depth) {
  const name = programName(head);
  if (name === null) return false;
  if (name === '') return args.every(openable);
  if (HARMLESS.has(name)) return true;
  if (name === 'git') return gitArguments(args);
  if (name === 'less') return lessArguments(args);
  if (name === 'bat' || name === 'batcat') return ownPager(args, depth, /^--config/);
  if (name === 'delta') return ownPager(args, depth, /^--(?:config|diff-args)/);
  if (name === 'sed' || name === 'gsed') return sedArguments(args);
  if (/^[gmn]?awk$/.test(name)) return awkArguments(args);
  if (name === 'uniq') return args.filter((w) => !/^-./.test(w.value)).length <= 1;
  if (name === 'fzf' || name === 'sk') return !args.some((w) => /^--(?:bind|preview|listen|history|with-shell|become)/.test(w.value));
  if (name in FILTERS) return !FILTERS[name] || !args.some((w) => FILTERS[name].test(w.value));
  if (name in FORGE_VERBS) return forgeArguments(name, args);
  if (name === 'xargs') {
    const rest = passedOn(args);
    return !!rest && (!rest.length || everydayCommand(rest, depth));
  }
  if (SHELLS.has(name)) {
    const script = shellScript(args);
    return script !== null && follows(script, depth + 1);
  }
  if (isEditor(name)) return editorArguments(name, args);
  return VIEWERS.has(name) && plainArguments(args);
}

function harmlessSetting(value) {
  const m = /^([A-Za-z_]\w*)=/.exec(value);
  if (!m) return false;
  if (!DISPLAY_NAMES.has(m[1])) return !STEERING_NAME_RE.test(m[1]);
  return m[1] !== 'LESS' || value.slice(5).split(/\s+/).filter(Boolean).every((v) => lessArguments([{ value: v.startsWith('-') || v.startsWith('+') ? v : `-${v}` }]));
}

function everydayStatement(st, depth) {
  if (st.bodies.length || st.redirects.some(({ op, target }) => (/^>?&>?$|^[<>]&$/.test(op) && /^(?:\d|-)$/.test(target.value) ? false : !/^\/dev\/(?:null|stdin|stdout|stderr)$/.test(target.value)))) return false;
  let at = 0;
  while (at < st.words.length && (LEADS.has(st.words[at].value) || harmlessSetting(st.words[at].value))) at++;
  return at === st.words.length || everydayCommand(st.words.slice(at), depth);
}

function functionBody(text) {
  const open = /^\s*(?:function\s+)?([A-Za-z_]\w{0,40})\s*\(\s*\)\s*\{(?=\s)/.exec(text);
  const close = text.lastIndexOf('}');
  if (!open || close < open[0].length) return null;
  const tail = text.slice(close + 1).trim().replace(/#$/, '').trim().replace(/;$/, '').trim();
  const call = /^;\s*([A-Za-z_]\w{0,40})(?:\s+(?:"\$[@*1-9]"|\$[@*1-9]|[\w.-]{1,40}))*$/.exec(tail);
  return call?.[1] === open[1] ? text.slice(open[0].length, close).trim().replace(/;$/, '') : null;
}

function follows(text, depth = 0) {
  if (depth > DEEPEST) return false;
  const body = functionBody(text);
  if (body !== null) return follows(body, depth + 1);
  const statements = statementsOf(text);
  return !!statements?.length && statements.every((st) => everydayStatement(st, depth));
}

function oneCommand(text) {
  const statements = statementsOf(text);
  const [st] = statements ?? [];
  return statements?.length === 1 && !st.redirects.length && !st.bodies.length && st.words.length ? st.words : null;
}

function everydayProgram(v) {
  if (follows(v)) return true;
  const command = oneCommand(v);
  const name = command && programName(command[0]);
  return !!name && !RUNNERS.has(name.toLowerCase()) && !isEditor(name) && plainArguments(command.slice(1));
}

function everydayHelper(v) {
  if (v.startsWith('!')) {
    if (follows(v.slice(1))) return true;
    const command = oneCommand(v.slice(1));
    const name = command && programName(command[0]);
    return !!name && !RUNNERS.has(name.toLowerCase()) && command.some((w) => CREDENTIAL_WORD_RE.test(w.value)) && plainArguments(command.slice(1));
  }
  const command = oneCommand(v);
  if (!command) return false;
  const name = programName(command[0]);
  if (!name || (/[\\/]/.test(command[0].value) && !/^git-credential-[\w.-]+$/.test(name))) return false;
  return command.slice(1).every((w) => plainFlag(w.value) || (!w.expands && !w.value.startsWith('-') && FILE_RE.test(w.value)));
}

function lessHelper(v) {
  const command = oneCommand(v.replace(/^\|{0,2}-?\s*/, ''));
  const name = command && programName(command[0]);
  return !!name && LESS_HELPER_RE.test(name) && command.slice(1).every((w) => /^%[%s]$/.test(w.value) || plainFlag(w.value) || SIMPLE_RE.test(w.value));
}

function everydaySetting(key, value) {
  const v = readable(value);
  if (v === null || key.length > 400) return false;
  const k = key.toLowerCase();
  if (k === 'core.hookspath') return /^(?:\$PWD\b|\$\{PWD\}|\.\u0001)/.test(value) && /^(?:\.|\$PWD|\$\{PWD\})(?:\/(?!\.\.(?:\/|$))[\w.-]{1,60}){1,8}$/.test(v);
  if (k.startsWith('alias.')) return v.startsWith('!') && follows(v.slice(1));
  if (/^credential\..*?helper$/.test(k)) return !v || everydayHelper(v);
  return !v || everydayProgram(v);
}

const LOADERS = words('BASH_ENV ENV ZDOTDIR PYTHONSTARTUP NODE_REPL_EXTERNAL_MODULE GIT_TEMPLATE_DIR');
const PROGRAMS = words('GIT_PAGER PAGER MANPAGER GIT_EDITOR GIT_SEQUENCE_EDITOR EDITOR VISUAL GIT_ASKPASS SSH_ASKPASS');
const MENTIONS_RE = /LESS(?:OPEN|CLOSE)|PAGER|EDITOR|VISUAL|ASKPASS|(?:\bENV|BASH_ENV|ZDOTDIR|PYTHONSTARTUP|NODE_REPL_EXTERNAL_MODULE|GIT_TEMPLATE_DIR)=["']?\/dev\/null/;
const mentions = (text) => MENTIONS_RE.test(text) || (text.includes('git') && /\bconfig\b/.test(text));

function everydayVariable(name, value) {
  const lessTool = name === 'LESSOPEN' || name === 'LESSCLOSE';
  if (!lessTool && !PROGRAMS.has(name) && !LOADERS.has(name)) return false;
  const v = readable(value);
  if (!v) return false;
  if (LOADERS.has(name)) return v === '/dev/null';
  return lessTool ? lessHelper(v) : everydayProgram(v);
}

const CONFIG_VALUE_FLAGS = words('--file -f --blob --type --default --value --comment');

function configValueOf(st) {
  let i = st.words.findIndex((w) => /^(?:.*[\\/])?git(?:\.exe)?$/.test(w.value));
  if (i < 0) return null;
  for (i++; i < st.words.length && st.words[i].value.startsWith('-'); i++) if (/^-[Cc]$|^--(?:git-dir|work-tree|namespace)$/.test(st.words[i].value)) i++;
  if (st.words[i]?.value !== 'config') return null;
  for (i++; i < st.words.length && st.words[i].value.startsWith('-'); i++) if (CONFIG_VALUE_FLAGS.has(st.words[i].value)) i++;
  if (st.words[i]?.value === 'set') i++;
  return st.words[i + 1] ? { key: st.words[i].value, word: st.words[i + 1] } : null;
}

function everydayRanges(s, statements, base, out) {
  for (const st of statements) {
    for (const w of st.words) {
      const m = /^([A-Za-z_]\w*)=/.exec(w.value);
      if (!m || s.slice(w.from, w.from + m[0].length) !== m[0] || !everydayVariable(m[1], w.value.slice(m[0].length))) continue;
      out.push(PROGRAMS.has(m[1]) ? [base + w.from + m[0].length, base + w.to, 'x'] : [base + w.from, base + w.to, '']);
    }
    const set = configValueOf(st);
    if (set && everydaySetting(set.key, set.word.value)) out.push([base + set.word.from, base + set.word.to, 'x']);
  }
}

const marked = (text) => text.includes(PAD) || text.includes(RESULT);

export const isEverydayGitValue = (key, value) => !marked(value) && everydaySetting(key, value);

export function withoutEverydayPrograms(text) {
  if (!mentions(text) || marked(text)) return text;
  const s = folded(text);
  const ranges = [];
  const whole = statementsOf(s);
  if (whole) everydayRanges(s, whole, 0, ranges);
  const inside = whole ? whole.flatMap((st) => st.bodies) : [{ from: 0, to: s.length }];
  for (const { from, to } of inside) {
    for (let at = from; at < to; ) {
      const next = s.indexOf('\n', at);
      const end = next < 0 || next > to ? to : next;
      const line = s.slice(at, end).replace(/\r$/, '');
      const statements = mentions(line) ? statementsOf(line) : null;
      if (statements) everydayRanges(line, statements, at, ranges);
      at = end + 1;
    }
  }
  let out = '';
  let at = 0;
  for (const [from, to, word] of ranges.sort((a, b) => a[0] - b[0])) {
    if (from < at) continue;
    out += text.slice(at, from) + word;
    at = to;
  }
  return out + text.slice(at);
}
