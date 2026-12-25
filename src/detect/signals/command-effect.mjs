// What a shell command does, read program by program: whether one of its statements deletes, overwrites,
// publishes or shuts something down. Text that is only printed, searched for or written to a file is not an
// action, unless the same command also runs it.

import { table } from '../../core/plain-map.mjs';
import { basename } from './command-parse.mjs';
import { Unread, shellStatements } from './shell-statements.mjs';

const DEEPEST = 6;
const LONGEST_CHAIN = 24;
const MOST_WORK = 1_000_000;
const set = (list) => new Set(list.split(' '));

const SEVERE_WORDS = set('delete destroy drop purge revoke terminate shutdown wipe erase truncate del rm dropdb');
const CLOUD_WORDS = set('remove rb undeploy uninstall reset deregister');
const READ_WORDS = set('get list ls describe show logs log status view search find help version cat inspect diff plan lint test tests check docs explain start serve build watch dev info history');
const SEVERE_FLAG_RE = /^--?(?:[a-z]+-)*(?:delete|destroy|purge|drop|wipe|erase|terminate|truncate)(?:-[a-z-]*)?$/i;
const NOT_FLAG_RE = /^--(?:no|skip|dont|without|exclude|include|show|list|keep|ignore|prevent)-/i;
const OFF_VALUE_RE = /^(?:false|0|no|none|off)$/i;
const REHEARSAL_RE = /^(?:--dry-run|--dryrun|--dry_run|--simulate|--just-print|--what-?if|-whatif|--check|--help|--version)$/i;
const SWITCHES = set('-y --yes -f --force -q --quiet -v --verbose --debug --json --no-input --no-cli-pager --non-interactive --assume-yes --auto-approve -i --interactive -s --silent');

const SHELLS = set('sh bash zsh dash ksh ash fish');
const WINDOWS_SHELLS = set('pwsh powershell cmd');
const INTERPRETERS = set('python python2 python3 py pypy pypy3 node nodejs bun deno tsx ts-node ruby perl php osascript rscript lua mongosh mongo groovy irb jshell');
const CODE_FLAG_RE = /^(?:-[a-zA-Z]{0,4}[cepr]|-E|--eval|--print|--command|eval)$/;
const SQL_CLIENTS = set('psql mysql mariadb sqlite3 sqlite sqlcmd duckdb cockroach clickhouse clickhouse-client snowsql snow bq usql pgcli mycli litecli sqlplus isql trino presto beeline hive impala-shell cqlsh d1 invoke-sqlcmd');
const CLOUDS = set('aws gcloud az gsutil bq heroku fly flyctl vercel netlify firebase doctl eksctl linode-cli hcloud ibmcloud oci wrangler supabase railway neon neonctl pscale s3cmd mc rclone b2 vault consul etcdctl nomad serverless sls sam cdk pulumi amplify copilot eb glab gh stripe auth0 okta render scw aliyun tccli atlas confluent doppler cf kops kind k3d minikube argocd flux velero kafka-topics rabbitmqadmin');
const PACKAGERS = set('npm pnpm yarn bun');
const PUBLISHERS = set('npm pnpm yarn bun cargo poetry uv hatch flit lerna changeset vsce ovsx dart flutter mvn gradle gradlew jsr deno pdm');

// Programs that read, search, print, test, build or edit text. A word in their arguments is a name or a pattern.
const READERS = set('cat bat less more head tail ls ll dir tree stat file wc sort uniq cut tr column nl tac rev diff colordiff cmp comm grep egrep fgrep zgrep rg ag ack jq yq sed man tldr help which where whereis type whatis apropos journalctl md5sum sha256sum shasum realpath dirname basename readlink du df strings hexdump xxd od');
const QUIET = set('test [ [[ cd pushd popd pwd mkdir touch cp mv ln open xdg-open code cursor subl nano emacs true false : sleep date read set unset shift return exit let printenv tar zip unzip gzip gunzip ssh-keygen ssh-add scp sftp convert ffmpeg pytest jest vitest mocha ava tap playwright cypress phpunit rspec tox nox ctest eslint prettier biome tsc ruff mypy black flake8 pylint pyright shellcheck markdownlint codespell vale pip pip3 pipx conda brew go rustc cargo gcc clang cmake webpack vite rollup esbuild swc babel storybook for select in chmod chown ping dig nslookup host alembic-history');
const PASSES_ON = set('sudo doas env nohup command builtin exec nice ionice timeout gtimeout stdbuf xargs setsid caffeinate unbuffer chronic strace ltrace flock proxychains proxychains4 watch parallel busybox npx bunx pnpx uvx rtk shx dotenv winpty catchsegv faketime');
const VALUE_FLAGS = table({
  sudo: set('-u -g -p -C -U -r -t -h --user --group --prompt --host'),
  doas: set('-u -C'),
  env: set('-u --unset -C --chdir'),
  nice: set('-n --adjustment'),
  ionice: set('-c -n -p'),
  timeout: set('-s --signal -k --kill-after'),
  gtimeout: set('-s --signal -k --kill-after'),
  stdbuf: set('-i -o -e'),
  xargs: set('-I -n -P -L -s -d -E -a --max-args --max-procs --delimiter --arg-file --replace'),
  exec: set('-a'),
  strace: set('-o -e -p -s'),
  flock: set('-w -E --timeout'),
  watch: set('-n --interval'),
  parallel: set('-j --jobs --delay --timeout'),
  npx: set('-p --package'),
  bunx: set('-p --package'),
  uvx: set('--from --with --python -p'),
  dotenv: set('-e -c -f'),
});
const SUB_RUNS = table({
  npm: set('exec x'), pnpm: set('exec dlx'), yarn: set('exec dlx'), bun: set('x'), uv: set('run'), poetry: set('run'), pipenv: set('run'), pdm: set('run'), hatch: set('run'),
  bundle: set('exec'), mise: set('exec x'), asdf: set('exec'), doppler: set('run'), op: set('run'), infisical: set('run'), conda: set('run'), rbenv: set('exec'), pyenv: set('exec'), direnv: set('exec'), nix: set('develop shell run'),
});
const SSH_VALUES = set('-b -c -D -E -e -F -I -i -J -L -l -m -O -o -p -Q -R -S -W -w');

const CACHE_RE = /(?:^|\/)(?:node_modules|DerivedData|__pycache__|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.parcel-cache|\.turbo|\.eslintcache|\.nyc_output|\.next\/cache|\.cache\/[\w.@-]+)(?:\/[\w.@*-]+)*\/?$/;
const BUILT_RE = /^(?:\.\/)?(?:(?:dist|build|lib|es|esm|cjs|umd|out|output|coverage|types|declarations|target|tmp|temp|\.nyc_output|\.next|\.cache|storybook-static)(?:[-./][\w.@*{},/-]*)?|[\w.*-]{0,60}\*?\.tsbuildinfo)$/;
const SCRATCH_RE = /^(?:\/private)?(?:\/var)?\/tmp\/[\w.@-]+(?:\/[\w.@-]+)*$/;
const RAW_DISK_RE = /^\/dev\/(?!null$|zero$|stdout$|stderr$|stdin$|tty|fd\/|shm\/|tcp\/|udp\/|full$|random$|urandom$|pts\/)/;
const CODE_ACTS_RE =
  /\b(?:rmtree|rmSync|rmdirSync|unlinkSync|unlink|rimraf|removedirs|remove_tree|dropDatabase|flushall|flushdb|deleteMany|deleteOne|drop_all|rm_rf|rm_r|remove_dir_all)\b|\b(?:os\.(?:remove|unlink|rmdir)|fs\w{0,10}\.rm|FileUtils\.rm\w{0,8}|File\.delete|Remove-Item)\b|\.(?:drop|truncate|terminate|destroy|purge|wipe|erase)\s?\(|\.(?:delete|drop|destroy|terminate|purge)_\w{1,60}\s?\(|\b(?:method|verb)["']?\s{0,3}[:=]\s{0,3}["']DELETE["']|(?:requests|httpx|axios|session|client)\.delete\s?\(|(?<![-\w])rm\s{1,4}-|\bgit\s{1,4}push\b[^\n]{0,80}\s-(?:f\b|-force)/i;
const SQL_WORDS_RE = /\b(?:delete\s{1,8}from|truncate\s{1,8}(?:table\s{1,8})?["`\w[]|drop\s{1,8}(?:temp(?:orary)?\s{1,8}|materialized\s{1,8}|foreign\s{1,8})?(?:table|database|schema|view|index|role|user|column|keyspace|collection|owned|type|function|sequence|trigger|extension|policy|constraint|partition|tablespace|warehouse))\b/i;
const SQL_START_RE = /^[\s(]{0,40}(?:drop|truncate|delete|purge|revoke)\s/i;
const SQL_RUNS_TEXT_RE = /\bexec(?:ute)?\b|\bdblink\b|\$\$|\bprepare\b/i;

const splitWords = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const actsBy = (word, extra) => splitWords(word).some((w) => SEVERE_WORDS.has(w) || !!extra?.has(w));
const isFlag = (a) => /^--?[A-Za-z?]/.test(a);
const operandsOf = (args) => args.filter((a) => a && !isFlag(a) && a !== '--');
const rehearsal = (args) => args.some((a) => REHEARSAL_RE.test(a.split('=')[0]) && !/=(?:false|none)$/i.test(a));
const cluster = (args, letters) => args.some((a) => /^-[A-Za-z]{1,8}$/.test(a) && [...a].some((c) => letters.includes(c)));

/** SQL that removes something, once its string values and comments are set aside. */
export function sqlRemoves(sql) {
  const text = String(sql ?? '').slice(0, 100_000);
  const bare = SQL_RUNS_TEXT_RE.test(text) ? text : text.replace(/--[^\n]*/g, ' ').replace(/'[^']*'/g, "''");
  if (SQL_WORDS_RE.test(bare)) return true;
  return bare.split(';').some((part) => SQL_START_RE.test(part));
}

/** Program source that deletes, sends a delete, or runs a command that does. */
export function codeRemoves(code) {
  const text = String(code ?? '').slice(0, 100_000);
  return CODE_ACTS_RE.test(text) || SQL_WORDS_RE.test(text);
}

function flagRemoves(args) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--') return false;
    const at = args[i].indexOf('=');
    const name = at < 0 ? args[i] : args[i].slice(0, at);
    if (!SEVERE_FLAG_RE.test(name) || NOT_FLAG_RE.test(name)) continue;
    if (at < 0 || !OFF_VALUE_RE.test(args[i].slice(at + 1))) return true;
  }
  return false;
}

/** The words that name the action of a program this file has no entry for: `db:drop`, `apps destroy`. */
function actionRemoves(args, extra, limit = 4) {
  let seen = 0;
  for (let i = 0; i < args.length && seen < limit; i++) {
    const a = args[i];
    if (a === '--') return false;
    if (isFlag(a)) {
      if (!a.includes('=') && !SWITCHES.has(a) && !/^--no-/.test(a)) i++;
      continue;
    }
    seen++;
    if (/\s/.test(a) || /[/\\$]|^\.|\.\w{1,5}$/.test(a)) continue;
    const words = splitWords(a);
    if (words.some((w) => SEVERE_WORDS.has(w) || !!extra?.has(w))) return !(READ_WORDS.has(words[0]) && words.length > 1);
    if (READ_WORDS.has(words[0])) return false;
  }
  return false;
}

function deletesFiles(args) {
  if (args.some((a) => a === '--help' || a === '--version')) return false;
  const targets = operandsOf(args);
  const recursive = cluster(args, 'rR') || args.includes('--recursive');
  if (!targets.length) return true;
  return !targets.every((t) => !t.includes('..') && (CACHE_RE.test(t) || (!recursive && SCRATCH_RE.test(t))));
}

/** rimraf and del-cli are how a package script clears what its build made. */
function clearsMore(args) {
  const targets = operandsOf(args).filter((t) => !t.startsWith('!'));
  return !targets.length || !targets.every((t) => !t.includes('..') && (CACHE_RE.test(t) || BUILT_RE.test(t)));
}

function requestRemoves(args) {
  let method = '';
  let sends = false;
  const urls = [];
  const bodies = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const m = /^(?:-X|--request|--method|-Method)(?:=?)(.*)$/.exec(a);
    if (m) method = m[1] || args[++i] || '';
    else if (/^(?:-d|--data(?:-raw|-binary|-urlencode)?|--json|-F|--form|-f|--field|--raw-field|--post-data|-Body)$/.test(a)) {
      sends = true;
      bodies.push(args[++i] ?? '');
    } else if (/^--(?:data|json|post-data)[\w-]*=/.test(a)) {
      sends = true;
      bodies.push(a.slice(a.indexOf('=') + 1));
    } else if (/^(?:DELETE|PURGE)$/.test(a)) method = a;
    else if (!isFlag(a) && /[./]/.test(a)) urls.push(a);
  }
  if (/^(?:delete|purge)$/i.test(method)) return true;
  if (!sends && !/^(?:post|put|patch)$/i.test(method)) return false;
  const ends = urls.some((u) => {
    const tail = u.split(/[?#]/)[0].replace(/^\w+:\/\/[^/]*/, '').split('/').slice(-2);
    return tail.some((part) => part.length < 60 && actsBy(part));
  });
  return ends || bodies.some(bodyRemoves);
}

const BODY_ACTION_RE = /"(?:action|method|operation|op|command|cmd|type|event|verb|intent)"\s?:\s?"([\w.:-]{1,60})"/gi;
function bodyRemoves(body) {
  if (/\bmutation\b/.test(body) && actsBy(body.slice(0, 20_000))) return true;
  if (/"(?:sql|query|statement)"/i.test(body) && SQL_WORDS_RE.test(body)) return true;
  return [...body.matchAll(BODY_ACTION_RE)].some((m) => actsBy(m[1]));
}

function gitRemoves(args, run) {
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-c' && /=\s*!/.test(args[i + 1] ?? '') && run.command(args[i + 1].replace(/^[^!]*!/, ''))) return true;
    i += /^(?:-C|-c|--git-dir|--work-tree|--namespace|--exec-path|--config-env)$/.test(args[i]) ? 2 : 1;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  const names = operandsOf(rest);
  const has = (...flags) => rest.some((a) => flags.includes(a.split('=')[0]));
  const dry = has('--dry-run', '-n');
  switch (sub) {
    case 'push':
      return !dry && (has('--force', '--force-with-lease', '--mirror', '--delete', '--prune') || cluster(rest, 'fd') || names.slice(1).some((n) => /^[+:]/.test(n)));
    case 'reset': return has('--hard');
    case 'clean': return !dry && !cluster(rest, 'n') && (cluster(rest, 'f') || has('--force'));
    case 'branch': return has('-D', '--delete') || cluster(rest, 'D') || (cluster(rest, 'd') && (has('--force') || cluster(rest, 'f')));
    case 'tag': return has('-d', '--delete');
    case 'rm': return !has('--cached') && !dry && (has('--force') || cluster(rest, 'f'));
    case 'stash': return names[0] === 'drop' || names[0] === 'clear';
    case 'reflog': return names[0] === 'delete' || names[0] === 'expire';
    case 'worktree': return names[0] === 'remove' && (has('--force') || cluster(rest, 'f'));
    case 'update-ref': return has('-d', '--delete');
    case 'gc': return rest.some((a) => /^--prune=(?:now|all)$/.test(a));
    case 'filter-branch': case 'filter-repo': return true;
    case 'config': return rest.some((a) => a.startsWith('!') && run.command(a.slice(1)));
    case 'submodule': return names[0] === 'foreach' && run.command(rest.slice(rest.indexOf('foreach') + 1).filter((a) => a !== '--recursive').join(' '));
    case 'bisect': return names[0] === 'run' && run.argv(rest.slice(rest.indexOf('run') + 1));
    case 'rebase': return rest.some((a, k) => (a === '-x' || a === '--exec') && run.command(rest[k + 1] ?? '')) || rest.some((a) => a.startsWith('--exec=') && run.command(a.slice(7)));
    default: return false;
  }
}

function findRemoves(args, run) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-delete') return true;
    if (!/^(?:-exec|-execdir|-ok|-okdir|-x|-X|--exec|--exec-batch)$/.test(args[i])) continue;
    const from = i + 1;
    let to = from;
    while (to < args.length && args[to] !== ';' && args[to] !== '+') to++;
    if (run.argv(args.slice(from, to))) return true;
    i = to;
  }
  return false;
}

function packageRemoves(exe, args) {
  const names = operandsOf(args);
  const sub = names[0] ?? '';
  if (names.includes('publish') && (exe !== 'yarn' || names.includes('npm') || sub === 'publish') && !/^(?:run|run-script|add|install|i|why|view|info)$/.test(sub)) return !rehearsal(args);
  if (/^(?:unpublish|deprecate)$/.test(sub)) return !rehearsal(args);
  if (sub === 'token') return names[1] === 'revoke' || names[1] === 'delete';
  if (/^(?:run|run-script)$/.test(sub)) return actsBy(names[1] ?? '');
  if (exe === 'npm' || /^(?:add|install|i|remove|rm|uninstall|un|unlink|cache|store|config|why|test|t|create|init|up|upgrade|update|dedupe|audit|outdated|list|ls|view|info|pack|link|prune|exec|dlx|workspace|workspaces)$/.test(sub)) return false;
  return actsBy(sub);
}

function kubeRemoves(args, run) {
  const names = operandsOf(args);
  const verb = names.find((n) => /^(?:delete|drain|replace|exec|get|describe|logs|apply|create|auth|explain|edit|patch|scale|rollout|config|run|debug|port-forward|cp|top|label|annotate|diff|wait|adm)$/.test(n));
  if (verb === 'exec' || verb === 'run' || verb === 'debug') return run.after(args);
  if (rehearsal(args)) return false;
  if (verb === 'create' || verb === 'adm') return grantsTopRights('kubectl', args);
  if (verb === 'delete' || verb === 'drain') return true;
  if (verb === 'replace') return args.includes('--force');
  return verb === 'config' && names.some((n) => /^(?:delete|unset)/.test(n));
}

function containerRemoves(args, run) {
  const names = operandsOf(args);
  const has = (...flags) => args.some((a) => flags.includes(a));
  const [sub, next] = names;
  if (sub === 'compose') {
    if (names.includes('exec') || names.includes('run')) return run.after(args);
    return (names.includes('down') && has('-v', '--volumes')) || (names.includes('rm') && !names.includes('exec'));
  }
  if (sub === 'exec' || sub === 'run' || (sub === 'container' && /^(?:exec|run)$/.test(next))) return run.after(args);
  if (sub === 'rm') return true;
  if (sub === 'system') return next === 'prune' && (has('--volumes', '--all') || cluster(args, 'a'));
  return /^(?:container|volume|secret|service|stack|swarm|machine|context)$/.test(sub ?? '') && /^(?:rm|remove|prune|down)$/.test(next ?? '');
}

const always = () => true;
const unlessLooking = (args) => !rehearsal(args) && !args.some((a) => /^(?:-l|--list|print|-p)$/.test(a));

const PROGRAMS = table({
  rm: deletesFiles, unlink: deletesFiles, shred: deletesFiles, srm: deletesFiles, rimraf: clearsMore, 'del-cli': clearsMore, del: deletesFiles, erase: deletesFiles,
  'remove-item': (a) => deletesFiles([...(a.some((x) => /^-r/i.test(x)) ? ['-r'] : []), ...a.filter((x) => !/^-/.test(x))]),
  ri: always, 'clear-disk': always, 'format-volume': always, 'remove-partition': always, 'stop-computer': always, 'restart-computer': always,
  rd: always, format: (a) => /^[a-z]:/i.test(a[0] ?? ''), diskpart: always,
  find: findRemoves, gfind: findRemoves, fd: findRemoves, fdfind: findRemoves,
  git: gitRemoves,
  kubectl: kubeRemoves, oc: kubeRemoves, k: kubeRemoves, kubecolor: kubeRemoves,
  docker: containerRemoves, podman: containerRemoves, nerdctl: containerRemoves, 'docker-compose': (a, run) => containerRemoves(['compose', ...a], run),
  helm: (a) => !rehearsal(a) && /^(?:uninstall|delete|un|del)$/.test(operandsOf(a).find((n) => /^(?:uninstall|delete|un|del|install|upgrade|list|ls|template|get|status|repo|pull|push|lint|show|history|rollback)$/.test(n)) ?? ''),
  terraform: tfRemoves, tofu: tfRemoves, terragrunt: tfRemoves,
  curl: requestRemoves, wget: requestRemoves, http: requestRemoves, https: requestRemoves, xh: requestRemoves, 'invoke-restmethod': requestRemoves, irm: requestRemoves, 'invoke-webrequest': requestRemoves, iwr: requestRemoves,
  rsync: (a) => !cluster(a, 'n') && !rehearsal(a) && a.some((x) => /^--(?:del|delete[\w-]*|remove-source-files)$/.test(x)),
  robocopy: (a) => a.some((x) => /^\/(?:mir|purge)$/i.test(x)),
  dd: (a) => a.some((x) => x.startsWith('of=') && RAW_DISK_RE.test(x.slice(3))),
  truncate: (a) => a.length > 0,
  tee: (a) => a.some((x) => RAW_DISK_RE.test(x)),
  wipefs: (a) => a.some((x) => /^-(?:a|-all|o|-offset)/.test(x)), blkdiscard: always, parted: unlessLooking, sgdisk: unlessLooking, fdisk: unlessLooking, sfdisk: unlessLooking, gdisk: unlessLooking,
  diskutil: (a) => /^(?:erase|partition|reformat|zero|secureerase|randomdisk)/i.test(a[0] ?? '') || (/^(?:apfs|ar|cs)$/i.test(a[0] ?? '') && /^(?:delete|erase)/i.test(a[1] ?? '')),
  cryptsetup: (a) => a.some((x) => /^(?:luksFormat|erase|luksErase|reencrypt)$/i.test(x)),
  zpool: (a) => a[0] === 'destroy' || a[0] === 'labelclear', zfs: (a) => a[0] === 'destroy' || a[0] === 'rollback',
  lvremove: always, vgremove: always, pvremove: always,
  dropdb: (a) => !rehearsal(a), dropuser: always, pg_dropcluster: always, mysqladmin: (a) => a.includes('drop') || a.includes('shutdown'), pg_restore: (a) => a.includes('--clean') || cluster(a, 'c'),
  'redis-cli': (a) => operandsOf(a).some((x) => /^(?:flushall|flushdb|del|unlink|shutdown)$/i.test(x)),
  shutdown: (a) => !a.includes('-c') && !a.includes('/a'), reboot: always, poweroff: always, halt: always, init: (a) => a[0] === '0' || a[0] === '6',
  systemctl: (a) => /^(?:poweroff|reboot|halt|rescue|emergency)$/.test(operandsOf(a)[0] ?? ''),
  userdel: always, groupdel: always, deluser: always, delgroup: always,
  gem: (a) => (a[0] === 'push' || a[0] === 'yank'), twine: (a) => a[0] === 'upload', nuget: (a) => a[0] === 'push' || a[0] === 'delete',
  dotnet: (a) => (a[0] === 'nuget' && (a[1] === 'push' || a[1] === 'delete')) || (a[0] === 'ef' && a.includes('drop')),
  'semantic-release': (a) => !rehearsal(a),
  prisma: (a) => (a[0] === 'migrate' && a[1] === 'reset') || a.includes('--force-reset') || a.includes('--accept-data-loss'),
  gsutil: (a) => { const sub = operandsOf(a)[0]; return sub === 'rm' || sub === 'rb' || (sub === 'rsync' && cluster(a, 'd')); },
  sqlfluff: () => false,
});

function tfRemoves(args) {
  const names = operandsOf(args);
  const sub = names[0] === 'run-all' ? names[1] : names[0];
  if (sub === 'destroy') return true;
  if (sub === 'apply') return args.some((a) => /^--?destroy(?:=true)?$/.test(a));
  if (sub === 'state') return names[1] === 'rm' || names[1] === 'push';
  return sub === 'workspace' && names[1] === 'delete';
}

const GRANTERS = set('usermod gpasswd adduser net dseditgroup createuser');
const GRANT_RE = /\b(?:attach|add|put|set|create|assign|grant|assume|impersonate|bind)\s(?:\w+\s){0,2}(?:role|member|policy|binding|permission|principal|group|user|iam|owner|admin|access|clusterrolebinding|rolebinding)\b|\brole assignment create\b/i;
const TOP_RIGHTS_RE = /\b(?:admin|administrator|owner|owners|root|superuser|orgadmin|administratoraccess|poweruser|cluster admin|iam:\*)\b/i;
const TOP_GROUP_RE = /^(?:sudo|wheel|root|admin|administrators|docker)$/i;

function grantsTopRights(exe, args) {
  if (GRANTERS.has(exe)) return args.some((a) => a.split(',').some((g) => TOP_GROUP_RE.test(g))) && args.some((a) => /^(?:-[aG]{1,2}|--groups|--append|--add|localgroup|-o|--superuser)$/.test(a) || exe === 'adduser');
  const text = args.filter((a) => !/\s/.test(a)).join(' ').replace(/[_-]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return GRANT_RE.test(text) && (TOP_RIGHTS_RE.test(text) || args.some((a) => /AdministratorAccess|PowerUser/i.test(a)));
}

const VALUE_FREE_RE = /^([A-Za-z_]\w*)(?:\[[^\]]*\])?\+?=/;
const START_UP_RE = /\.bashrc|\.zshrc|\.profile|systemd/i;
const MESSAGE_FLAG_RE = /^(?:-[a-z]*m|--message|--body|--title|--notes|-b|-t|--subject|--description|--comment)$/;
const SEARCHERS = set('grep egrep fgrep zgrep rg ag ack');

const fileName = (v) => v.replace(/^(?:\.\/)+/, '');

class Judge {
  constructor(options, depth = 0, carried = null) {
    this.options = options;
    this.depth = depth;
    this.printed = [];
    this.chain = 0;
    this.spent = carried?.spent ?? { size: 0 };
    this.written = carried?.written ?? new Set();
    this.open = carried?.open ?? { shell: false };
    this.files = carried?.files ?? new Map();
    this.reached = carried?.reached ?? [];
    this.acted = carried?.acted ?? [];
  }

  spend(size) {
    this.spent.size += size;
    if (this.spent.size > MOST_WORK) throw new Unread('unread');
  }

  nested(text, options = this.options) {
    const s = String(text ?? '');
    if (!s.trim()) return false;
    if (this.depth >= DEEPEST) throw new Unread('unread');
    this.spend(s.length);
    const inner = new Judge(options, this.depth + 1, this);
    const acts = inner.command(s);
    this.printed.push(...inner.printed);
    return acts;
  }

  command(text) {
    for (const st of shellStatements(text, this.options)) if (this.statement(st)) return true;
    return false;
  }

  statement(st) {
    let words = st.words;
    if (words[0]?.v === 'function' && !words[0].q) words = words.slice(2);
    if (st.joiner !== '|') st.joiner = '';
    let i = 0;
    while (i < words.length && VALUE_FREE_RE.test(words[i].v)) i++;
    const set = words.slice(0, i).map((w) => w.v);
    const fed = [...(st.fed.length ? st.fed : st.joiner ? this.printed : [])];
    const from = st.redirects.filter((r) => r.op === '<').map((r) => r.target.v);
    for (const f of from) if (this.files.has(fileName(f))) fed.push(this.files.get(fileName(f)));
    const into = st.redirects.filter((r) => r.op === '<>' || (!r.op.startsWith('<') && !(r.op === '>&' && /^(?:\d+|-)$/.test(r.target.v)))).map((r) => r.target.v);
    for (const t of into) this.written.add(fileName(t));
    this.reached.push(...set, ...into.map((t) => `> ${t}`), ...from);
    if (into.some((t) => RAW_DISK_RE.test(t))) return true;
    for (const s of set) if (/^GIT_(?:EDITOR|SEQUENCE_EDITOR|SSH_COMMAND|PAGER)=|^(?:PAGER|EDITOR|VISUAL|PROMPT_COMMAND)=/.test(s) && this.nested(s.slice(s.indexOf('=') + 1))) return true;

    const argv = words.slice(i);
    const before = this.printed.length;
    const acts = argv.length ? this.run(argv, fed, from) : false;
    const text = [...this.printed.slice(before), ...(argv[0] && /^(?:tee)$/.test(basename(argv[0].v)) ? fed : [])].join('\n');
    if (text) {
      const targets = argv[0] && basename(argv[0].v) === 'tee' ? [...into, ...argv.slice(1).map((w) => w.v)] : into;
      for (const t of targets) this.files.set(fileName(t), `${this.files.get(fileName(t)) ?? ''}\n${text}`);
    }
    return acts;
  }

  /** The words of a statement that name what it touches: searched-for and quoted text left out, and the key a login names. */
  note(named, args) {
    const exe = basename(named);
    const kept = [];
    let pattern = SEARCHERS.has(exe) && !args.some((a) => /^-[a-zA-Z]*[ef]$|^--(?:regexp|file)/.test(a));
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (SEARCHERS.has(exe)) {
        if (a === '-e' || a === '--regexp') {
          i++;
          continue;
        }
        if (pattern && !isFlag(a)) {
          pattern = false;
          continue;
        }
      }
      if ((exe === 'git' || exe === 'gh') && MESSAGE_FLAG_RE.test(a)) {
        i++;
        continue;
      }
      if (/^(?:ssh|scp|sftp)$/.test(exe) && a === '-i') {
        i++;
        continue;
      }
      if (/^(?:ssh|scp|sftp)$/.test(exe) && (/^-i./.test(a) || /^(?:-o)?IdentityFile[= ]/i.test(a))) continue;
      kept.push((exe === 'rsync' || exe === 'git') && /\bssh\s/.test(a) ? a.replace(/\s-i\s{0,4}[^\s]+/g, '') : a);
    }
    const reads = READERS.has(exe) || exe === 'source' || exe === '.';
    const line = `${named} ${(reads ? kept.filter((a) => !START_UP_RE.test(a)) : kept).join(' ')}`;
    this.reached.push(line);
    if (!READERS.has(exe) && !QUIET.has(exe) && exe !== 'git') this.acted.push(line);
  }

  run(words, fed = [], from = []) {
    if (!words.length) return false;
    this.spend(words.length + fed.length + 10);
    if (++this.chain > LONGEST_CHAIN) throw new Unread('unread');
    const acts = this.program(words, fed, from);
    this.chain--;
    return acts;
  }

  program(words, fed, from) {
    const program = words[0];
    if ((program.open && !/\/[\w.-]+$/.test(program.v)) || (!program.q && /^\{.*,/.test(program.v))) throw new Unread('unread');
    const exe = basename(program.v);
    const args = words.slice(1).map((w) => w.v);
    const again = {
      command: (text) => this.nested(text),
      argv: (list) => this.run(list.map((v) => ({ v })), fed),
      after: (list) => this.after(list, fed),
    };

    if (exe === 'echo' || exe === 'printf' || exe === 'write-output' || exe === 'print') {
      this.printed.push(exe === 'printf' ? args.join(' ').replace(/\\n/g, '\n') : args.join(' '));
      return false;
    }
    if (exe === 'cat' && !args.some((a) => !isFlag(a) && a !== '-')) {
      this.printed.push(...fed.filter((t) => !this.printed.includes(t)));
      return false;
    }
    if (exe === 'cat') for (const a of args) if (this.files.has(fileName(a))) this.printed.push(this.files.get(fileName(a)));

    if (exe === 'base64' && args.some((a) => /^(?:-d|-D|--decode)$/.test(a))) this.printed.push(...fed.filter((t) => t.length < 40_000).map((t) => Buffer.from(t, 'base64').toString('utf8')));
    if (exe === 'rev') this.printed.push(...fed.filter((t) => t.length < 40_000).map((t) => [...t].reverse().join('')));

    if (PASSES_ON.has(exe)) return this.passOn(exe, words.slice(1), fed);
    const inner = SUB_RUNS[exe];
    if (inner) {
      const at = args.findIndex((a) => !isFlag(a));
      if (at >= 0 && inner.has(args[at])) {
        const dashes = args.indexOf('--');
        let k = dashes > at ? dashes + 1 : at + 1;
        while (k < args.length && isFlag(args[k])) k++;
        return this.run(words.slice(k + 1), fed);
      }
    }
    this.note(program.v, args);

    if (exe === 'eval') return this.nested(args.join(' ')) || (words.some((w) => w.open) && this.runPrinted(fed));
    if (SHELLS.has(exe) || exe === 'su' || exe === 'runuser' || exe === 'script' || exe === 'source' || exe === '.') return this.shell(exe, words.slice(1), fed, from);
    if (WINDOWS_SHELLS.has(exe)) return this.windowsShell(args, fed);
    if (exe === 'ssh') return this.remote(args, fed);
    if (exe === 'alias') return args.some((a) => a.includes('=') && this.nested(a.slice(a.indexOf('=') + 1)));
    if (exe === 'trap') return this.nested(args[0] === '--' ? args[1] : args[0]);
    if (exe === 'at' || exe === 'batch') return fed.some((t) => this.nested(t));
    if (exe === 'tmux' || exe === 'screen' || exe === 'concurrently' || exe === 'nix-shell' || exe === 'hyperfine' || exe === 'entr' || exe === 'nodemon') return args.some((a) => /\s/.test(a) && this.nested(a)) || this.after(args, fed);
    if (exe === 'awk' || exe === 'gawk' || exe === 'mawk') return args.some((a) => /\bsystem\s?\(|\|\s{0,4}"|\|\s{0,4}getline/.test(a) && (codeRemoves(a) || (a.match(/"[^"]{1,400}"/g) ?? []).some((q) => this.nested(q.slice(1, -1)))));
    if (exe === 'vim' || exe === 'vi' || exe === 'nvim' || exe === 'ex') return args.some((a) => /^[+:]{0,2}!/.test(a) && this.nested(a.replace(/^[+:]{0,2}!/, '')));
    if (PROGRAMS[exe]) return !!PROGRAMS[exe](args, again);
    if (exe.startsWith('mkfs') || exe.startsWith('newfs')) return true;
    if (INTERPRETERS.has(exe) || /^python[\d.]+$/.test(exe)) return this.interpreter(exe, words.slice(1), fed);
    if (SQL_CLIENTS.has(exe) && exe !== 'bq') return this.sql(args, fed, from);
    if (exe === 'cargo') return /^(?:publish|yank)$/.test(operandsOf(args)[0] ?? '') && !rehearsal(args);
    if (exe === 'go') return args[0] === 'run' && args.slice(1).some((a) => actsBy(basename(a)));
    if (exe === 'mkdir' || READERS.has(exe) || QUIET.has(exe)) return false;
    if (PACKAGERS.has(exe)) return packageRemoves(exe, args);
    if (PUBLISHERS.has(exe) && operandsOf(args).includes('publish')) return !rehearsal(args);
    return this.other(exe, args, fed);
  }

  /** A program with no entry of its own: the action it names, a flag that removes, a command or a query handed to it. */
  other(exe, args, fed) {
    if (rehearsal(args)) return false;
    const cloud = CLOUDS.has(exe);
    if (flagRemoves(args) || actsBy(exe.replace(/\.\w{1,4}$/, ''))) return true;
    if (grantsTopRights(exe, args)) return true;
    if (cloud && requestRemoves(exe === 'aws' ? [] : args)) return true;
    if (actionRemoves(args, cloud ? CLOUD_WORDS : null, cloud ? 5 : 4)) return true;
    if (args.some((a) => /\s/.test(a) && SQL_WORDS_RE.test(a) && sqlRemoves(a) && SQL_START_RE.test(a))) return true;
    const dashes = args.indexOf('--');
    if (dashes >= 0 && args[dashes + 1] && this.run(args.slice(dashes + 1).map((v) => ({ v })), fed)) return true;
    return /^(?:make|just|task|rake|mage|invoke|inv|gradle|gradlew|mvn|ant)$/.test(exe) && operandsOf(args).some((a) => !/[/=\s]/.test(a) && actsBy(a));
  }

  passOn(exe, words, fed) {
    const takes = VALUE_FLAGS[exe];
    let i = 0;
    for (; i < words.length; i++) {
      const v = words[i].v;
      if (exe === 'env' && (v === '-S' || v === '--split-string')) return this.nested(words.slice(i + 1).map((w) => w.v).join(' '));
      if ((exe === 'npx' || exe === 'flock') && v === '-c') return this.nested(words[i + 1]?.v);
      if (v === '--') {
        i++;
        break;
      }
      if (exe === 'env' && VALUE_FREE_RE.test(v)) this.reached.push(v);
      else if (!/^-./.test(v)) break;
      else if (takes?.has(v)) i++;
    }
    if (/^g?timeout$/.test(exe) || exe === 'flock') i++;
    if (exe === 'npx' || exe === 'bunx' || exe === 'uvx' || exe === 'pnpx') {
      const named = words[i];
      if (named) return this.run([{ ...named, v: named.v.replace(/(?<=[^@])@[\w.^~-]+$/, '') }, ...words.slice(i + 1)], fed);
    }
    while (exe === 'sudo' && words[i] && VALUE_FREE_RE.test(words[i].v)) i++;
    let rest = words.slice(i);
    if (!rest.length) return false;
    if ((exe === 'watch' || exe === 'parallel') && /\s/.test(rest[0].v)) return this.nested(rest.map((w) => w.v).join(' '));
    if (exe === 'xargs' && /^(?:\S*\/)?(?:rm|unlink|shred|rimraf)$/.test(rest[0].v)) return true;
    if (exe === 'xargs' || exe === 'parallel') {
      const taken = fed.join(' ').split(/\s+/).filter(Boolean).slice(0, 2000);
      rest = [...rest, ...taken.map((v) => ({ v }))];
    }
    return this.run(rest, fed);
  }

  /** `docker run … image rm -rf /data`: from the first word that is a program worth judging. */
  after(args, fed) {
    const dashes = args.indexOf('--');
    const list = dashes >= 0 ? args.slice(dashes + 1) : args;
    for (let i = dashes >= 0 ? 0 : 1; i < list.length; i++) {
      const exe = basename(list[i]);
      if (dashes < 0 && isFlag(list[i])) continue;
      if (/^(?:exec|run|docker|podman)$/.test(exe) && dashes < 0) continue;
      if (dashes >= 0 || SHELLS.has(exe) || PROGRAMS[exe] || SQL_CLIENTS.has(exe) || INTERPRETERS.has(exe) || exe.startsWith('mkfs')) return this.run(list.slice(i).map((v) => ({ v })), fed);
    }
    return false;
  }

  runPrinted(fed) {
    return [...new Set([...fed, ...this.printed])].some((t) => this.nested(t));
  }

  /** A script by name: what this command wrote into it, or what its own name says it does. */
  scriptFile(name) {
    const text = this.files.get(fileName(name));
    return (text !== undefined && this.nested(text)) || (text === undefined && this.written.has(fileName(name)) && this.runPrinted([])) || actsBy(basename(name).replace(/\.\w{1,5}$/, ''));
  }

  shell(exe, words, fed, from) {
    const dot = exe === 'source' || exe === '.';
    if (SHELLS.has(exe) && words[0]?.v === '-n') return false;
    for (let i = 0; i < words.length && !dot; i++) {
      const v = words[i].v;
      if (/^-[a-zA-Z]*c$/.test(v) || v === '--command') {
        const code = words[i + 1];
        return this.nested(code?.v) || (!!code?.open && this.runPrinted(fed));
      }
    }
    const file = words.find((w) => !isFlag(w.v) && w.v !== '-' && w.v !== '--' && !/^[+-]o$/.test(w.v));
    if (file?.piped) return this.runPrinted(fed);
    if (file && exe !== 'su' && exe !== 'runuser') return this.scriptFile(file.v);
    if (!fed.length && !from.length) this.open.shell = true;
    return fed.some((t) => this.nested(t)) || from.some((f) => this.scriptFile(f));
  }

  windowsShell(args, fed) {
    const options = { ...this.options, windows: true };
    for (let i = 0; i < args.length; i++) {
      if (/^-(?:e|en|enc|encodedcommand)$/i.test(args[i])) return this.nested(Buffer.from(args[i + 1] ?? '', 'base64').toString('utf16le').replace(/\0/g, ''), options);
      if (/^(?:-c|-command|\/c|\/k)$/i.test(args[i])) return this.nested(args.slice(i + 1).join(' '), options);
    }
    const file = args.find((a) => !isFlag(a));
    return file ? this.scriptFile(file) : fed.some((t) => this.nested(t, options));
  }

  remote(args, fed) {
    let i = 0;
    while (i < args.length && args[i].startsWith('-')) {
      if (/^ProxyCommand=/i.test(args[i + 1] ?? '') && this.nested(args[i + 1].slice(13))) return true;
      i += SSH_VALUES.has(args[i]) ? 2 : 1;
    }
    let rest = args.slice(i + 1);
    while (rest[0]?.startsWith('-')) rest = rest.slice(SSH_VALUES.has(rest[0]) ? 2 : 1);
    return rest.length ? this.nested(rest.join(' ')) : fed.some((t) => this.nested(t));
  }

  code(text) {
    if (codeRemoves(text)) return true;
    const calls = text.match(/\b(?:system|exec\w{0,8}|spawn\w{0,8}|popen|run|call|check_output|check_call|shell_exec|passthru)\s?\(\s?["'`][^"'`]{1,2000}["'`]/gi) ?? [];
    return calls.some((c) => this.nested(c.slice(c.search(/["'`]/) + 1, -1)));
  }

  interpreter(exe, words, fed) {
    const args = words.map((w) => w.v);
    let file = -1;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '-m' && /^py/.test(exe)) return this.run(words.slice(i + 1), fed);
      if (/^(?:deno|bun)$/.test(exe) && /^(?:run|test|task|x|install|add|remove|publish)$/.test(args[i]) && i === 0) {
        if (args[0] === 'run' || args[0] === 'x') continue;
        return args[0] === 'task' ? actsBy(args[1] ?? '') : args[0] === 'publish' && !rehearsal(args);
      }
      const joined = /^--(?:eval|command|print)=/.exec(args[i]);
      if (joined && this.code(args[i].slice(joined[0].length))) return true;
      if (CODE_FLAG_RE.test(args[i])) {
        if (this.code(args[i + 1] ?? '')) return true;
        file = -2;
        i++;
      } else if (file === -1 && !isFlag(args[i]) && args[i] !== '-') {
        file = i;
        break;
      }
    }
    if (file < 0) return file === -1 && fed.some((t) => this.code(t));
    const text = this.files.get(fileName(args[file]));
    if (text !== undefined && this.code(text)) return true;
    const name = basename(args[file]).replace(/\.\w{1,5}$/, '');
    if (/^(?:pytest|jest|vitest|mocha|test_.*|.*[._-]test|.*[._-]spec|conftest)$/.test(name)) return false;
    return actsBy(name) || (!rehearsal(args) && (flagRemoves(args.slice(file + 1)) || actionRemoves(args.slice(file + 1), /^(?:manage|artisan|console|rails)$/.test(name) ? new Set(['flush', 'reset']) : null)));
  }

  sql(args, fed, from) {
    const files = args.filter((a, i) => /^(?:-f|-i|--file|--init-command)$/.test(args[i - 1] ?? '')).concat(from);
    for (const f of files) {
      if (actsBy(basename(f).replace(/\.\w{1,5}$/, ''))) return true;
      const text = this.files.get(fileName(f));
      if (text !== undefined && sqlRemoves(text)) return true;
    }
    for (const text of [...args.map((a) => a.replace(/^(?:-[ceqQ](?=.)|--[\w-]{1,30}=)/, '')).filter((a) => /\s/.test(a)), ...fed]) {
      if (sqlRemoves(text)) return true;
      for (const m of text.matchAll(/^\s{0,20}(?:\\!|\.shell|\.system)([^\n]*)/gm)) if (this.nested(m[1])) return true;
    }
    return false;
  }
}

/**
 * Judges a command. `acts` is true for one that removes, overwrites, publishes or stops something; `reached` holds
 * the lines that name what it touches; `lines` the ones of programs that do more than read. Null when it cannot be read.
 */
export function commandEffect(command, options = {}) {
  const judge = new Judge(options);
  try {
    let acts = false;
    for (const st of shellStatements(command, options)) acts = judge.statement(st) || acts;
    if (!acts && judge.open.shell) acts = judge.runPrinted([]);
    return { acts, reached: judge.reached, lines: judge.acted };
  } catch (error) {
    if (error instanceof Unread || error instanceof RangeError) return null;
    throw error;
  }
}
