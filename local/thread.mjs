import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const name = "zivelo-thread-local"
const app = name + "-app"
const database = name + "-db"
const origin = "http://127.0.0.1:4010"

const run = (command, args, quiet = false) => spawnSync(command, args, { cwd: root, stdio: quiet ? "ignore" : "inherit" }).status === 0
const docker = (...args) => { if (!run("docker", args)) throw new Error("Falló docker " + args[0]) }
const exists = (...args) => run("docker", args, true)

function startDocker() {
  if (exists("info")) return
  if (run("colima", ["version"], true)) run("colima", ["start"])
  if (!exists("info")) throw new Error("Docker no está disponible. Inícialo y vuelve a intentar.")
}

async function up() {
  startDocker()
  docker("build", "-t", name, "-f", "local/Dockerfile", ".")
  if (!exists("network", "inspect", name)) docker("network", "create", name)
  // The volume is the only thing that survives "down". The database is not published to the computer.
  if (exists("container", "inspect", database)) docker("start", database)
  else {
    docker("run", "-d", "--name", database, "--network", name, "--restart", "unless-stopped",
      "-v", name + ":/data/db", "--tmpfs", "/data/configdb", "mongo:8.0")
  }
  if (exists("container", "inspect", app)) docker("rm", "-f", app)
  docker("run", "-d", "--name", app, "--network", name, "--restart", "unless-stopped",
    "-p", "127.0.0.1:4010:4010", "-e", "MONGODB_URI=mongodb://" + database + ":27017", name)
  for (let attempt = 0; attempt < 60; attempt++) {
    const ready = await fetch(origin + "/api/v1/ready").then(response => response.ok, () => false)
    if (ready) return console.log("Zivelo Thread local listo en " + origin)
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  throw new Error("La app no respondió. Revisa: docker logs " + app)
}

function down() {
  for (const container of [app, database]) {
    if (exists("container", "inspect", container)) docker("rm", "-f", container)
  }
  if (exists("network", "inspect", name)) docker("network", "rm", name)
  console.log("Detenido. Los datos siguen en el volumen " + name + ".")
}

const actions = { up, down }
try {
  const action = actions[process.argv[2]]
  if (!action) throw new Error("Uso: node local/thread.mjs up|down")
  await action()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
