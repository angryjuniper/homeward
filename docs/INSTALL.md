# Installing Homeward

Homeward is a small server that has to be running whenever you want its home screen on the TV. If it stops, the TV
goes back to Vizio's own home.

## Choose where to run it

> [!IMPORTANT]
> **Not every setup in this guide has been tested.** Homeward was developed and is used every day in a Proxmox
> container, with one TV. The Docker and Linux steps were run on a clean system with the simulated TV. The Raspberry Pi,
> Mac, Windows and cloud steps were researched and written with care, but **nobody has tried them on those machines
> yet**, so expect that a step may need adjusting.

| Where | Good for | Tested in development? |
|---|---|---|
| [Raspberry Pi or Linux machine](#raspberry-pi-or-linux) | Most people. Always on, cheap to run | Linux: yes, on Debian 13 (x64) with the simulated TV. Pi: **researched, not tested** |
| [Docker](#docker) | A NAS or a server that already runs containers | Yes, on Linux with the simulated TV. NAS, Mac and Windows: **researched, not tested** |
| [Proxmox container](#proxmox) | A home server with Proxmox | Yes, with a real TV. This is how it runs day to day |
| [Mac or Windows computer](#mac-or-windows) | Trying it out, or a computer that is always on | **Researched, not tested** |
| [Cloud server](#cloud-server) | Rarely worth it. Read the section first | **Researched, not tested** |

If you use one that hasn't been tested, please [open an issue](https://github.com/angryjuniper/homeward/issues) to say how
it went, even if everything worked.

## What it needs

- The same home network as the TV. The server must reach the TV on port 7345, and the TV must reach the server on
  port 8787. Guest networks and "client isolation" usually block this.
- [Node.js](https://nodejs.org) 22 or newer (24 recommended). There are no packages to install.
- Very little hardware. As a guide, this is the container it was developed for and runs in:

| | Given to it | Used |
|---|---|---|
| Processor | 1 core | Under 1% while the TV is on (desktop-class processor; a Pi will use more) |
| Memory | 512 MB | About 90 MB for Homeward |
| Disk | 4 GB | About 900 MB, nearly all of it Debian and Node.js |
| System | Debian 13, Node.js 24 | |

Developing it takes more, because the tests open several browsers at once. Running it doesn't.

## First steps, wherever you run it

1. In your router, reserve a fixed address for the TV, and one for the machine that will run Homeward.
2. Get the project: `git clone https://github.com/angryjuniper/homeward.git`, or on GitHub choose **Code → Download ZIP**.
3. Copy `config.example.json` to `config.json` and put in the TV's address. If you don't use Jellyfin, remove
   `"jellyfin"` from `home`. The [README](../README.md#settings) explains every setting.

Then follow one section below. The addresses in them are examples.

## Raspberry Pi or Linux

For Raspberry Pi OS, Debian or Ubuntu. On a Pi use the 64-bit system, because Node.js no longer publishes 32-bit
versions for it. That means a Pi 3, 4, 5 or Zero 2 W. These steps were tested on Debian 13 on a PC, not on a Pi.

**1. Install Node.js.** The `nodejs` package that comes with Debian 13 is version 20, which is too old, so use
[NodeSource](https://github.com/nodesource/distributions):

```sh
sudo apt update && sudo apt install -y curl git
curl -fsSL https://deb.nodesource.com/setup_24.x -o nodesource_setup.sh
sudo -E bash nodesource_setup.sh
sudo apt install -y nodejs
node --version
```

**2. Get Homeward** and give it a user of its own:

```sh
sudo git clone https://github.com/angryjuniper/homeward.git /opt/homeward
cd /opt/homeward
sudo useradd --system --home-dir /opt/homeward --shell /usr/sbin/nologin homeward
sudo install -d -o homeward -g homeward -m 700 data
sudo cp config.example.json config.json
sudo nano config.json
```

**3. Pair and try it.** The TV shows a PIN to type in. `--once` opens the page a single time; press Home on the remote
to leave it, then Ctrl+C.

```sh
sudo -u homeward node server/pair.js
sudo -u homeward node server/main.js --once
```

**4. Start it, now and at every boot:**

```sh
sudo cp deploy/homeward.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now homeward
```

| To | Run |
|---|---|
| See what it's doing | `journalctl -u homeward -f` |
| Restart after changing settings | `sudo systemctl restart homeward` |
| Update | `cd /opt/homeward && sudo git pull && sudo systemctl restart homeward` |
| Go back to Vizio's home | `sudo systemctl disable --now homeward` |

If the machine has a firewall, let the TV in. With `ufw`:
`sudo ufw allow from 192.168.1.50 to any port 8787 proto tcp`

## Docker

`compose.yaml` uses the official Node.js image, so there is nothing to build.

**1. Set the address.** Inside a container Homeward can't tell what address the TV should use, so put the **Docker
machine's** address in `config.json`. Set the time zone too, because containers normally use UTC:

```json
"server": { "port": 8787, "publicUrl": "http://192.168.1.10:8787/" },
"timeZone": "America/New_York",
```

**2. Pair, then start it,** from the project folder:

```sh
mkdir -p data && sudo chown 1000 data
docker compose run --rm homeward node server/pair.js
docker compose up -d
```

| To | Run |
|---|---|
| See what it's doing | `docker compose logs -f` |
| Restart after changing settings | `docker compose restart` |
| Update | `git pull && docker compose pull && docker compose up -d --force-recreate` |
| Go back to Vizio's home | `docker compose down` |

If port 8787 is taken, change the **first** number in `ports`, such as `"8790:8787"`, and use that one in `publicUrl`.

## Proxmox

`deploy/to-container.sh` installs Homeward in a Debian container and updates it later. It needs a git clone, not
the ZIP.

1. Create an unprivileged Debian 13 container with 1 core, 512 MB of memory, 4 GB of disk and a fixed address. Turn on
   **Start at boot**.
2. Install Node.js inside it, as in step 1 of [Raspberry Pi or Linux](#raspberry-pi-or-linux). You are root there,
   so leave out `sudo`.
3. On the Proxmox host, in the project folder, with your container's number in place of 114:

```sh
pct exec 114 -- mkdir -p /opt/homeward
pct push 114 config.json /opt/homeward/config.json --perms 644
deploy/to-container.sh 114
pct exec 114 -- runuser -u homeward -- sh -c 'cd /opt/homeward && node server/pair.js'
```

The script ends with `activating` the first time, because Homeward keeps restarting until it is paired. After that
it starts working by itself. To update, run `git pull` and the script again;
your settings and pairing are kept. Any logos and artwork you added are copied too.

## Mac or Windows

> [!NOTE]
> Researched, not tested in development.

This suits trying Homeward out. For everyday use the computer has to stay awake whenever someone might use the TV, so
turn off automatic sleep or choose a machine that is always on.

Install the LTS version of [Node.js](https://nodejs.org), do the [first steps](#first-steps-wherever-you-run-it), then
in the project folder:

```sh
node server/pair.js
node server/main.js --once
node server/main.js
```

The last one is the full experience and runs until you press Ctrl+C.

If the computer asks whether Node.js may accept connections or find devices on your network, allow it, on
**private** networks only. If Windows didn't ask, run this in PowerShell as administrator:

```powershell
New-NetFirewallRule -DisplayName "Homeward" -Direction Inbound -Protocol TCP -LocalPort 8787 -Profile Private -Action Allow
```

### Start it when you sign in

**Windows,** in PowerShell, from the project folder:

```powershell
$action = New-ScheduledTaskAction -Execute (Get-Command node).Source -Argument "server/main.js" -WorkingDirectory $PWD.Path
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "Homeward" -Action $action -Trigger $trigger -Settings $settings
```

To undo it: `Unregister-ScheduledTask -TaskName "Homeward"`

**Mac:** save this as `~/Library/LaunchAgents/homeward.plist`. Replace `/Users/you/homeward` with the project's
folder and `/usr/local/bin/node` with what `which node` prints:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>homeward</string>
  <key>ProgramArguments</key>
  <array><string>/usr/local/bin/node</string><string>server/main.js</string></array>
  <key>WorkingDirectory</key><string>/Users/you/homeward</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/tmp/homeward.log</string>
  <key>StandardErrorPath</key><string>/tmp/homeward.log</string>
</dict>
</plist>
```

Start it with `launchctl load -w ~/Library/LaunchAgents/homeward.plist`, and undo it with `launchctl unload -w` and the
same path.

## Cloud server

> [!NOTE]
> Researched, not tested in development. Only the delay below was measured, in the simulator.

**Running it at home is better.** A cloud server can't see your TV, so it needs a private connection (VPN) into your
home network, provided by something at home that is always on. That device could usually run Homeward itself.
The home screen would also stop whenever your internet does, and take longer to come back after each press of Home:
about 0.6 seconds longer with a 100 ms round trip, measured in the simulator.

**Never open the TV's port 7345 or Homeward's port 8787 to the internet**, not even for a test. Homeward has no
login, so anyone who found it could control your TV.

If you still want to, for example because your router already runs a VPN:

1. Connect the cloud server and your **router** with a site-to-site VPN such as WireGuard. The TV can't run a VPN
   app, so the router has to carry its traffic both ways: cloud server to TV on port 7345, and TV to cloud server on
   port 8787.
2. On the cloud server, close port 8787 to everything except the VPN.
3. Install Homeward as for [Linux](#raspberry-pi-or-linux) or [Docker](#docker). Set `server.publicUrl` to the cloud
   server's **VPN** address and `timeZone` to your own.
4. Check the connection from the cloud server before pairing: `node server/probe.js 192.168.1.50` should print your
   TV's model.

## Something not working?

See [HELP.md](HELP.md).
