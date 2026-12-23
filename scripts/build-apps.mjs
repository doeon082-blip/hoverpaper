// 무엇: 이 컴퓨터에서 만들 수 있는 설치 파일을 만들어 dist-apps/에 모은다(npm run build:mac|android|win).
// 왜: 도구마다 결과물이 깊은 폴더에 생겨 찾기 어렵고, 순서를 외우지 않아도 되게.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FRONTEND = path.join(ROOT, 'frontend')
const BUNDLE = path.join(FRONTEND, 'src-tauri/target/release/bundle')
const OUT = path.join(ROOT, 'dist-apps')
const WIN = process.platform === 'win32'

function stop(message) {
  console.error(message)
  process.exit(1)
}

function run(cmd, args, { cwd = FRONTEND, env = process.env } = {}) {
  console.log(`\n=== ${cmd} ${args.join(' ')}`)
  const result = spawnSync(cmd, args, { cwd, env, stdio: 'inherit', shell: WIN })
  if (result.status !== 0) stop(`실패했어요: ${cmd} ${args.join(' ')}\nnpm run doctor로 빠진 도구를 확인해 주세요.`)
}

function collect(file, name = path.basename(file)) {
  mkdirSync(OUT, { recursive: true })
  const to = path.join(OUT, name)
  // 앞서 만든 앱 폴더에 덮어쓰면 옛 파일이 섞인다.
  rmSync(to, { recursive: true, force: true })
  cpSync(file, to, { recursive: true, verbatimSymlinks: true })
  console.log(`완료: dist-apps/${name}`)
}

const collectAll = (folder, ending) =>
  readdirSync(path.join(BUNDLE, folder))
    .filter((name) => name.endsWith(ending))
    .forEach((name) => collect(path.join(BUNDLE, folder, name)))

const builds = {
  mac() {
    if (process.platform !== 'darwin') stop('맥 앱은 맥에서만 만들 수 있어요.')
    // CI=true면 dmg 창 꾸미기(Finder 자동 조작)를 건너뛰어 터미널에서도 실패하지 않는다.
    run('npm', ['run', 'tauri', 'build', '--', '--bundles', 'app,dmg'], {
      env: { ...process.env, CI: 'true' },
    })
    collect(path.join(BUNDLE, 'macos/HoverPaper.app'))
    collectAll('dmg', '.dmg')
  },
  android() {
    run('npm', ['run', 'build'])
    run('npx', ['cap', 'sync', 'android'])
    run(WIN ? 'gradlew.bat' : './gradlew', ['assembleDebug'], { cwd: path.join(FRONTEND, 'android') })
    const { version } = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
    collect(path.join(FRONTEND, 'android/app/build/outputs/apk/debug/app-debug.apk'), `HoverPaper-${version}-debug.apk`)
  },
  win() {
    if (!WIN) stop('윈도우 설치 파일은 윈도우 PC에서만 만들 수 있어요. 저장소를 옮겨 다시 실행해 주세요.')
    // 뒤에 붙인 값(-Server http://<맥>:8000)은 스크립트로 그대로 넘긴다.
    run('powershell', ['-File', path.join(ROOT, 'scripts/build-windows.ps1'), ...process.argv.slice(3)], { cwd: ROOT })
    collectAll('nsis', '.exe')
    collectAll('msi', '.msi')
  },
}

const target = process.argv[2]
if (!Object.hasOwn(builds, target)) stop('사용: npm run build:mac | build:android | build:win')
builds[target]()
