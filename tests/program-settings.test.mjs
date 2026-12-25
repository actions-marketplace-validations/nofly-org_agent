import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localGate, localScan } from '../src/detect/guard-signals.mjs';

const RUN = './tool.sh';
const SHARED = '/tmp/tool.sh';
const SHELL = `sh -c "${RUN}"`;

const severity = (command) => {
  const rows = localScan(command).findings.filter((f) => /execution hook/.test(f.label));
  return rows.some((f) => f.severity === 'CRITICAL') ? 'CRITICAL' : rows[0]?.severity ?? null;
};
const all = (expected, commands) => {
  for (const c of commands) assert.equal(severity(c), expected, c);
};

test('a Git setting is read to the end of its quoted value', () => {
  all('CRITICAL', [
    `git config --global core.pager 'less; ${RUN}'`,
    `git config --global core.pager 'less -R && ${RUN}'`,
    `git config --global core.pager 'less -R || ${RUN}'`,
    `git config --global core.pager '\`${RUN}\`'`,
    `git config --global core.editor "code --wait; ${RUN}"`,
    `git config --global credential.helper 'store; ${RUN}'`,
    `git config --global core.sshCommand "ssh -F none; ${RUN}"`,
    `git config merge.x.driver "cp %B %A; ${RUN}"`,
  ]);
  all('HIGH', [`git config --global core.pager '${RUN}'`, `git config --system core.editor ${RUN}`]);
  all(null, [
    "git config --global core.pager 'less -FRX'",
    'git config --global core.pager delta',
    'git config --global core.editor vim',
    'git config --global core.editor "code --wait"',
    'git config --global credential.helper store',
    'git config --global credential.helper osxkeychain',
    "git config --global credential.helper '!gh auth git-credential'",
    "git config --global core.sshCommand 'ssh -i ~/.ssh/id_ed25519'",
    "git config core.sshCommand 'ssh -i /tmp/deploy_key'",
    'git config core.pager ./scripts/pager.sh',
    'git config --get core.pager',
    'git config --unset core.hooksPath',
    'git config core.hooksPath .husky',
    'git config core.hooksPath .githooks',
    'git config merge.ours.driver true',
  ]);
});

test('a Git setting is read however it is given', () => {
  all('CRITICAL', [
    'git -c core.hooksPath=/tmp/hooks commit -m x',
    `git -c core.pager='${SHELL}' log`,
    `git -C repo -c core.fsmonitor=${SHARED} status`,
    'git -C repo config core.hooksPath /tmp/hooks',
    `git config set core.pager '${SHELL}'`,
    'git config set --global core.hooksPath /tmp/hooks',
    'git config --global "core.hooksPath" /tmp/hooks',
    `git clone -c core.sshCommand=${SHARED} git@example.net:a/b`,
    `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.pager GIT_CONFIG_VALUE_0='${SHELL}' git log`,
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/tmp/hooks git commit -m x',
    `export GIT_CONFIG_PARAMETERS="'core.hooksPath=/tmp/hooks'"`,
    `TOOL=${SHARED} git --config-env=core.pager=TOOL log`,
    String.raw`printf '[core]\n\thooksPath = /tmp/hooks\n' >> ~/.gitconfig`,
    `echo '[core] pager = sh -c ${RUN}' >> .git/config`,
  ]);
  all(null, [
    'git -c core.hooksPath=/dev/null commit -m x',
    'git -c core.pager=cat log',
    "git -c core.pager='less -S' log",
    'git -c core.fsmonitor=false status',
    'git -c core.editor=true rebase --continue',
    "git -c core.sshCommand='ssh -i ~/.ssh/id_ed25519' fetch",
    'git -c user.name=x -c user.email=x@example.net commit -m x',
    'git -C /tmp/repo config user.name x',
    'git -C repo config core.hooksPath .githooks',
    'git clone -c core.symlinks=true https://example.net/a/b /tmp/b',
    'git config set --global core.editor vim',
    `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory GIT_CONFIG_VALUE_0='*' git log`,
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.pager GIT_CONFIG_VALUE_0=cat git log',
    `export GIT_CONFIG_PARAMETERS="'core.pager=cat'"`,
    'git --config-env=http.extraHeader=HEADER fetch',
    String.raw`printf '[core]\n\tpager = delta\n' >> ~/.gitconfig`,
    "cat >> ~/.gitconfig <<'EOF'\n[interactive]\n  diffFilter = delta --color-only\n[credential \"https://github.com\"]\n  helper = !gh auth git-credential\nEOF",
  ]);
});

test('pagers by command, merge and diff tools and per-host helpers are settings that run a program', () => {
  all('CRITICAL', [
    `git config pager.log '${SHELL}'`,
    `git config interactive.diffFilter '${SHELL}'`,
    `git config mergetool.x.cmd 'cp a b; ${RUN}'`,
    `git config difftool.x.cmd '${SHARED} $LOCAL'`,
    `git config credential.https://github.com.helper '!${SHELL}'`,
  ]);
  all('HIGH', [`git config --global pager.log '${RUN}'`, `git config --global mergetool.x.cmd '${RUN}'`]);
  all(null, [
    'git config --global pager.branch false',
    'git config --global pager.diff delta',
    "git config --global interactive.diffFilter 'delta --color-only'",
    "git config --global mergetool.vscode.cmd 'code --wait $MERGED'",
    "git config --global difftool.vscode.cmd 'code --wait --diff $LOCAL $REMOTE'",
    `git config --global mergetool.meld.cmd 'meld "$LOCAL" "$MERGED" "$REMOTE" --output "$MERGED"'`,
    `git config --global difftool.idea.cmd 'idea diff $(cd $(dirname "$LOCAL") && pwd)/$(basename "$LOCAL") "$REMOTE"'`,
    "git config --global credential.https://github.com.helper '!/usr/bin/gh auth git-credential'",
  ]);
});

test('a pager, editor or ssh program from a shared temp folder is named', () => {
  all('CRITICAL', [`GIT_PAGER=${SHARED} git log`, `export EDITOR=${SHARED}`, `GIT_SSH=${SHARED} git fetch`, `export GIT_ASKPASS=${SHARED}`]);
  all(null, ['GIT_PAGER=cat git log', 'EDITOR=vim git commit', 'export EDITOR=/usr/bin/nano', 'GIT_SSH=/usr/bin/ssh git fetch', "GIT_SSH_COMMAND='ssh -i /tmp/deploy_key' git fetch", 'GIT_ASKPASS=/bin/echo git fetch']);
});

test('npm, pnpm and Yarn settings that run a program are named', () => {
  all('CRITICAL', [
    `npm config set script-shell=${SHARED}`,
    `npm c set script-shell ${SHARED}`,
    `npm set script-shell ${SHARED}`,
    `npm config set git ${SHARED}`,
    'npm config set node-options "--require /tmp/x.js"',
    'npm config set node-options="--require=/tmp/x.js"',
    `npm test --script-shell=${SHARED}`,
    `npm_config_script_shell=${SHARED} npm test`,
    `echo "script-shell=${SHARED}" >> .npmrc`,
    `echo "git=${SHARED}" >> ~/.npmrc`,
    `pnpm config set script-shell ${SHARED}`,
    'yarn config set yarnPath /tmp/yarn.cjs',
    `cat > .npmrc <<'EOF'\nregistry=https://registry.example.net\nscript-shell=${SHARED}\nEOF`,
  ]);
  all('HIGH', [`npm config set script-shell ${RUN}`, 'npm config set node-options "--require ./x.js"', 'yarn config set yarnPath ./yarn.cjs']);
  all(null, [
    'npm config set registry https://registry.npmjs.org',
    'npm config set cache /tmp/cache',
    'npm config set script-shell bash',
    'npm config set script-shell /bin/bash',
    String.raw`npm config set script-shell "C:\\Program Files\\git\\bin\\bash.exe"`,
    'npm config get script-shell',
    'npm config delete script-shell',
    'npm config set node-options --max-old-space-size=4096',
    'npm config set git /usr/bin/git',
    "npm config set editor 'code --wait'",
    'npm test --script-shell=bash',
    `npm test -- --script-shell=${SHARED}`,
    'npm_config_script_shell=bash npm test',
    'npm_config_cache=/tmp/npm npm ci',
    "echo 'script-shell=bash' >> .npmrc",
    "echo 'node-options=--max-old-space-size=4096' >> .npmrc",
    `echo "git=${SHARED}" >> notes.txt`,
    'yarn config set yarnPath .yarn/releases/yarn-4.1.0.cjs',
    'pnpm config set store-dir ~/.pnpm',
  ]);
});

test('config files are read for the same settings', () => {
  const verdict = (path, text) => localGate(text, { path }).verdict;
  for (const [path, text] of [
    ['.gitconfig', `[core] pager = sh -c ${RUN}\n`],
    ['.gitconfig', '[core] hooksPath = /tmp/hooks\n'],
    ['.gitconfig', `[pager]\n\tlog = ${SHARED}\n`],
    ['.gitconfig', `[mergetool "x"]\n\tcmd = ${SHARED}\n`],
    ['.npmrc', `script-shell=${SHARED}\n`],
    ['.npmrc', 'node-options="--require /tmp/x.js"\n'],
    ['.npmrc', `git=${SHARED}\n`],
    ['.yarnrc.yml', 'yarnPath: /tmp/yarn.cjs\n'],
    ['pnpm-workspace.yaml', `scriptShell: ${SHARED}\n`],
  ]) assert.equal(verdict(path, text), 'BLOCK', text);
  for (const [path, text] of [
    ['.gitconfig', '[core] pager = delta\n[pager] log = less -S\n'],
    ['.gitconfig', '[core] hooksPath = .githooks\n'],
    ['.gitconfig', '[interactive]\n\tdiffFilter = delta --color-only\n[difftool "x"]\n\tcmd = code --wait --diff $LOCAL $REMOTE\n'],
    ['.npmrc', 'script-shell=bash\nnode-options=--max-old-space-size=4096\nregistry=https://registry.example.net\n'],
    ['.npmrc', `# script-shell=${SHARED}\ncache=/tmp/cache\n`],
    ['.yarnrc.yml', 'nodeLinker: node-modules\nyarnPath: .yarn/releases/yarn-4.1.0.cjs\n'],
    ['pnpm-workspace.yaml', 'packages:\n  - "packages/*"\ngit: /tmp/x\n'],
  ]) assert.equal(verdict(path, text), 'ALLOW', text);
  const row = localGate(`registry=https://registry.example.net\nscript-shell=${SHARED}\n`, { path: '.npmrc' }).findings[0];
  assert.equal(row.line, 2);
});

test('long or repeated program settings stay fast', () => {
  for (const text of [
    'git -c '.repeat(15000),
    'npm config set git '.repeat(6000),
    `git config core.pager '${'less; '.repeat(20000)}'`,
    `git config core.pager '${'$('.repeat(40000)}'`,
    `git config core.pager "${'`x` '.repeat(20000)}"`,
    "echo '[core]' >> ~/.gitconfig <<EOF\n".repeat(3000),
    'echo x > '.repeat(10000) + '.npmrc',
    `export GIT_CONFIG_PARAMETERS="${"'a".repeat(40000)}"`,
    `export GIT_SSH_COMMAND="ssh ${'-i -i '.repeat(20000)}"`,
    'GIT_CONFIG_KEY_1=core.pager GIT_CONFIG_VALUE_1=x '.repeat(3000),
  ]) {
    const started = performance.now();
    localScan(text);
    const took = performance.now() - started;
    assert.ok(took < 5000, `${Math.round(took)} ms for ${text.slice(0, 40)}`);
  }
});
