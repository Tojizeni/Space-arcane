import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Stars, useGLTF } from '@react-three/drei'
import { Box3, Line3, Object3D, Plane, Vector3 } from 'three'

const M = '/models/'
const PLAYER = M + 'sci_fi_spaceship_FINAL.glb'
const GUNSHIP = M + 'sci_fi_gunship.glb'
const DROPSHIP = M + 'space_ship.glb'
const ROCK = M + 'meteor.glb'
const BIG_ROCK = M + 'met02_meteor.glb'
const FAR_ROCK = M + 'meteor_far.glb'

// har laser ka apna hisab: cooldown (sec), speed, damage, pierce = aar paar
const WEAPONS = [
    { name: 'Plasma Lance', url: M + 'laser_plasma.glb', cooldown: 0.18, speed: 80, damage: 1, size: 4, pierce: false },
    { name: 'Ion Vortex', url: M + 'laser_ion.glb', cooldown: 0.35, speed: 60, damage: 2, size: 4.5, pierce: false },
    { name: 'Void Reaper', url: M + 'laser_void.glb', cooldown: 0.8, speed: 45, damage: 4, size: 5.5, pierce: true },
]
const POOL = 6

const ENEMIES = [
    { url: GUNSHIP, size: 4, hp: 2, speed: 12, start: [-4, 0, -30], kind: 'hunter' },
    { url: GUNSHIP, size: 4, hp: 2, speed: 12, start: [3, 1, -60], kind: 'shooter' },
    { url: DROPSHIP, size: 4.5, hp: 3, speed: 10, start: [4, -1, -45], rotation: [-0.35, 0, 0], kind: 'shooter' },
    { url: DROPSHIP, size: 4.5, hp: 3, speed: 10, start: [-2, 2, -75], rotation: [-0.35, 0, 0], kind: 'strafer' },
    { url: ROCK, size: 2.4, hp: 2, speed: 16, spin: 1.2, start: [1, -2, -40] },
    { url: ROCK, size: 1.8, hp: 1, speed: 19, spin: 2, start: [-5, 2, -55] },
    { url: BIG_ROCK, size: 5, hp: 6, speed: 8, spin: 0.4, start: [5, 1, -80] },
]

const LIMIT_X = 10
const LIMIT_Y = 5
const random = (min, max) => min + Math.random() * (max - min)

// model ko center karta hai, tay size deta hai aur andar ki lights hatata hai
function Model({ url, size, rotation = [0, 0, 0] }) {
    const { scene } = useGLTF(url)
    const { object, scale, offset } = useMemo(() => {
        const object = scene.clone(true)
        const lights = []
        object.traverse((o) => o.isLight && lights.push(o))
        lights.forEach((l) => l.removeFromParent())
        const box = new Box3().setFromObject(object)
        const dims = box.getSize(new Vector3())
        const scale = size / Math.max(dims.x, dims.y, dims.z)
        const offset = box.getCenter(new Vector3()).negate()
        return { object, scale, offset }
    }, [scene, size])

    return (
        <group rotation={rotation} scale={scale}>
            <primitive object={object} position={offset} />
        </group>
    )
}

// raste ke bahar, peeche background mein bahte hue meteors
function BackgroundRocks({ count = 45 }) {
    const { scene } = useGLTF(FAR_ROCK)
    const mesh = useRef()
    const dummy = useMemo(() => new Object3D(), [])
    const { geometry, material } = useMemo(() => {
        scene.updateMatrixWorld(true)
        let found
        scene.traverse((o) => { if (o.isMesh) found = o })
        const geometry = found.geometry.clone().applyMatrix4(found.matrixWorld)
        geometry.center()
        geometry.computeBoundingSphere()
        const s = 1 / geometry.boundingSphere.radius
        geometry.scale(s, s, s)
        return { geometry, material: found.material }
    }, [scene])

    const [rocks] = useState(() =>
        Array.from({ length: count }, () => {
            const side = Math.random() < 0.5 ? -1 : 1
            const wide = Math.random() < 0.7
            return {
                x: wide ? side * random(12, 45) : random(-40, 40),
                y: wide ? random(-20, 20) : side * random(9, 25),
                z: random(-130, 10),
                size: random(0.3, 2.2),
                speed: random(3, 9),
                spin: random(-0.8, 0.8),
                angle: random(0, 6),
            }
        }),
    )

    useFrame((_, delta) => {
        const dt = Math.min(delta, 0.05)
        rocks.forEach((r, i) => {
            r.z += r.speed * dt
            r.angle += r.spin * dt
            if (r.z > 15) r.z = -130
            dummy.position.set(r.x, r.y, r.z)
            dummy.rotation.set(r.angle, r.angle * 0.7, 0)
            dummy.scale.setScalar(r.size)
            dummy.updateMatrix()
            mesh.current.setMatrixAt(i, dummy.matrix)
        })
        mesh.current.instanceMatrix.needsUpdate = true
    })

    return <instancedMesh ref={mesh} args={[geometry, material, count]} frustumCulled={false} />
}

const START_Z = [-55, -70, -62, -80, -45, -90, -110]
const LANES = [-7.5, -2.5, 2.5, 7.5] // har ship ki apni lane
const FORWARD = new Vector3(0, 0, -1)
const radiusOf = (i) => ENEMIES[i].size * 0.4
const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v))

// mouse se nishana, lock-on lasers, momentum aur takkar
function World({ weapon, setWeapon, addScore, damage, over }) {
    const keys = useRef({})
    const player = useRef()
    const reticle = useRef()
    const enemies = useRef([])
    const bullets = useRef([])
    const booms = useRef([])
    const shots = useRef([])
    const cooldown = useRef(0)
    const [state] = useState(() => ({
        velocity: new Vector3(),
        safe: 0,
        shots: Array.from({ length: 16 }, () => ({ active: false, velocity: new Vector3() })),
        aim: new Vector3(),
        toTarget: new Vector3(),
        closest: new Vector3(),
        previous: new Vector3(),
        path: new Line3(),
        plane: new Plane(new Vector3(0, 0, 1), 40), // z = -40
        enemies: ENEMIES.map((e) => ({ hp: e.hp, vx: 0, vy: 0, vz: e.speed, life: 0, t: random(0, 6) })),
        bullets: WEAPONS.flatMap((_, w) =>
            Array.from({ length: POOL }, () => ({
                w, active: false, hit: new Set(), dir: new Vector3(), target: -1, life: 0,
            })),
        ),
    }))

    const respawn = (i, z = random(-120, -90)) => {
        const s = state.enemies[i]
        const ship = ENEMIES[i].kind
        enemies.current[i].position.set(
            ship ? LANES[i] + random(-1, 1) : random(-LIMIT_X, LIMIT_X),
            ship ? random(-2, 2) : random(-LIMIT_Y, LIMIT_Y),
            z,
        )
        Object.assign(s, { hp: ENEMIES[i].hp, vx: random(-2, 2), vy: random(-1, 1), vz: ENEMIES[i].speed })
        Object.assign(s, {
            speed: ENEMIES[i].speed * random(0.85, 1.1),
            steer: 0, // -1 left, 0 seedha, 1 right
            steerY: 0, // -1 neeche, 0 seedha, 1 upar
            next: random(0.5, 2),
            dodge: 0,
            fire: random(2, 4),
            hold: random(4, 7),
            holdZ: random(-45, -30),
        })
        if (ship) s.vx = s.vy = 0
        s.vz = s.speed
        // meteor ship ki taraf phenka jata hai, phir seedha behta hai
        if (!ENEMIES[i].kind && player.current) {
            const time = -z / s.speed
            const p = enemies.current[i].position
            s.vx = (player.current.position.x - p.x) / time + random(-1.5, 1.5)
            s.vy = (player.current.position.y - p.y) / time + random(-1, 1)
        }
        s.life += 1 // purane lock wali laser naye enemy ka peecha na kare
        state.bullets.forEach((b) => b.hit.delete(i))
    }

    useLayoutEffect(() => {
        ENEMIES.forEach((_, i) => respawn(i, START_Z[i]))
    }, [])

    useEffect(() => {
        const down = (e) => {
            if (e.code === 'Space' || e.code.startsWith('Shift') || e.code.startsWith('Arrow')) e.preventDefault()
            keys.current[e.code] = true
            const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code)
            if (n >= 0) setWeapon(n)
        }
        const up = (e) => { keys.current[e.code] = false }
        const mouseDown = () => { keys.current.Mouse = true }
        const mouseUp = () => { keys.current.Mouse = false }
        const events = { keydown: down, keyup: up, pointerdown: mouseDown, pointerup: mouseUp }
        Object.entries(events).forEach(([name, fn]) => window.addEventListener(name, fn))
        return () => Object.entries(events).forEach(([name, fn]) => window.removeEventListener(name, fn))
    }, [setWeapon])

    const explode = (position, size) => {
        const boom = booms.current.find((b) => !b.visible) || booms.current[0]
        boom.position.copy(position)
        boom.userData = { age: 0, size }
        boom.visible = true
    }

    useFrame(({ raycaster, pointer, camera }, delta) => {
        if (over) return
        const dt = Math.min(delta, 0.05)
        const k = keys.current
        const ship = player.current
        const v = state.velocity

        // vacuum: thrust se raftaar banti hai, chorne par ship behti rehti hai
        const dirX = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0)
        const dirY = (k.ArrowUp || k.KeyW ? 1 : 0) - (k.ArrowDown || k.KeyS ? 1 : 0)
        v.x += dirX * 30 * dt
        v.y += dirY * 24 * dt
        v.multiplyScalar(Math.exp((k.ShiftLeft ? -4 : -0.35) * dt)) // Shift = brake
        v.clampLength(0, 16)
        ship.position.x += v.x * dt
        ship.position.y += v.y * dt
        // kinare par halka sa uchhal
        if (Math.abs(ship.position.x) > LIMIT_X) { ship.position.x = clamp(ship.position.x, LIMIT_X); v.x *= -0.4 }
        if (Math.abs(ship.position.y) > LIMIT_Y) { ship.position.y = clamp(ship.position.y, LIMIT_Y); v.y *= -0.4 }
        // ship ka jhukao thrust se, raftaar se nahi
        ship.rotation.z += (-dirX * 0.6 - ship.rotation.z) * 3 * dt
        ship.rotation.x += (dirY * 0.25 - ship.rotation.x) * 3 * dt
        state.safe -= dt
        ship.visible = state.safe <= 0 || Math.floor(state.safe * 12) % 2 === 0

        camera.position.x += (ship.position.x * 0.35 - camera.position.x) * 4 * dt
        camera.position.y += (4.5 + ship.position.y * 0.35 - camera.position.y) * 4 * dt

        // nishana aur lock-on
        raycaster.setFromCamera(pointer, camera)
        raycaster.ray.intersectPlane(state.plane, state.aim)
        let lock = -1
        let best = Infinity
        enemies.current.forEach((enemy, i) => {
            const z = enemy.position.z
            if (z > -2 || z < -90) return
            const miss = raycaster.ray.distanceToPoint(enemy.position) - radiusOf(i)
            if (miss < 2 && miss < best) { best = miss; lock = i }
        })
        const mark = lock >= 0 ? enemies.current[lock].position : state.aim
        reticle.current.position.copy(mark)
        reticle.current.quaternion.copy(camera.quaternion)
        reticle.current.scale.setScalar(lock >= 0 ? radiusOf(lock) + 0.4 : 1)
        reticle.current.material.color.set(lock >= 0 ? '#f87171' : '#7dd3fc')

        // fire
        cooldown.current -= dt
        if ((k.Space || k.Mouse) && cooldown.current <= 0) {
            const i = state.bullets.findIndex((b) => b.w === weapon && !b.active)
            if (i >= 0) {
                const b = state.bullets[i]
                const bullet = bullets.current[i]
                bullet.position.set(ship.position.x, ship.position.y, -3)
                b.dir.copy(mark).sub(bullet.position).normalize()
                b.target = lock
                b.targetLife = lock >= 0 ? state.enemies[lock].life : 0
                b.active = true
                b.life = 2.5
                b.hit.clear()
                cooldown.current = WEAPONS[weapon].cooldown
            }
        }

        // enemies ki harkat
        enemies.current.forEach((enemy, i) => {
            const e = ENEMIES[i]
            const s = state.enemies[i]
            const p = enemy.position
            s.t += dt
            let targetVz = s.speed
            if (e.kind) {
                // thori thori der baad: seedha, left ya right
                s.next -= dt
                if (s.next <= 0) {
                    s.steer = Math.floor(random(-1, 2))
                    s.steerY = Math.floor(random(-1, 2)) // dono saath = diagonal
                    s.next = random(1.2, 2.5)
                }

                // aapki laser aati dekh kar bachne ki koshish
                s.dodge -= dt
                if (s.dodge <= 0) {
                    const threat = state.bullets.findIndex((b, bi) => {
                        if (!b.active) return false
                        const q = bullets.current[bi].position
                        const ahead = q.z - p.z
                        return ahead > 0 && ahead < 30 && Math.hypot(q.x - p.x, q.y - p.y) < radiusOf(i) + 1.5
                    })
                    if (threat >= 0) {
                        s.dodge = 1.5 // lagataar nahi bach sakti
                        if (Math.random() < 0.6) {
                            const away = p.x >= bullets.current[threat].position.x ? 1 : -1
                            s.steer = Math.abs(p.x + away * 3) > LIMIT_X ? -away : away
                            s.vx = s.steer * 9
                            // upar ya neeche bhi nikalti hai
                            const up = p.y >= bullets.current[threat].position.y ? 1 : -1
                            s.steerY = Math.abs(p.y + up * 2) > LIMIT_Y ? -up : up
                            s.vy = s.steerY * 6
                            s.next = 0.8
                        }
                    }
                }
                s.vx += (s.steer * 4 - s.vx) * 2.5 * dt
                s.vy += (s.steerY * 3 - s.vy) * 2.5 * dt

                if (e.kind === 'shooter' && p.z < -10) {
                    if (p.z >= s.holdZ && s.hold > 0) { targetVz = 0; s.hold -= dt }
                    s.fire -= dt
                    if (s.fire <= 0 && p.z > -65) {
                        s.fire = random(3, 5)
                        const j = state.shots.findIndex((shot) => !shot.active)
                        if (j >= 0) {
                            const shot = state.shots[j]
                            shots.current[j].position.copy(p)
                            // thora aage ka andaza laga kar fire
                            const time = p.distanceTo(ship.position) / 32
                            shot.velocity.copy(ship.position).addScaledVector(v, time * 0.6)
                            shot.velocity.sub(p).setLength(32)
                            shot.active = true
                        }
                    }
                }
            }
            s.vz += (targetVz - s.vz) * 1.5 * dt
            p.x += s.vx * dt
            p.y += s.vy * dt
            p.z += s.vz * dt
            if (e.kind && Math.abs(p.x) > LIMIT_X) { p.x = clamp(p.x, LIMIT_X); s.vx *= -0.5; s.steer = -Math.sign(p.x) }
            if (e.kind && Math.abs(p.y) > LIMIT_Y) { p.y = clamp(p.y, LIMIT_Y); s.vy *= -0.5; s.steerY = -Math.sign(p.y) }
            if (e.spin) {
                enemy.children[0].rotation.x += e.spin * dt
                enemy.children[0].rotation.y += e.spin * 0.7 * dt
            } else {
                enemy.rotation.z = clamp(-s.vx * 0.05, 0.35) // seedhi rehti hain, halka jhukao
                enemy.rotation.x = clamp(-s.vy * 0.04, 0.25)
            }

            // player se takkar
            if (state.safe <= 0 && p.distanceTo(ship.position) < radiusOf(i) + 1.4) {
                v.x += (ship.position.x - p.x || 1) * 8
                v.y += (ship.position.y - p.y) * 8
                state.safe = 1.2
                explode(p, e.size)
                damage(Math.round(e.size * 5))
                respawn(i)
            } else if (p.z > 15) respawn(i)
        })

        // aapas mein takkar: bhaari cheez kam hilti hai
        for (let i = 0; i < ENEMIES.length; i++) {
            for (let j = i + 1; j < ENEMIES.length; j++) {
                const a = enemies.current[i].position
                const c = enemies.current[j].position
                const gap = a.distanceTo(c)
                const min = radiusOf(i) + radiusOf(j)
                if (gap >= min || gap === 0) continue
                state.toTarget.copy(c).sub(a).divideScalar(gap)
                const ma = ENEMIES[i].size ** 3
                const mc = ENEMIES[j].size ** 3
                const shareA = mc / (ma + mc)
                const n = state.toTarget
                a.addScaledVector(n, -(min - gap) * shareA)
                c.addScaledVector(n, (min - gap) * (1 - shareA))
                const sa = state.enemies[i]
                const sc = state.enemies[j]
                const closing = (sa.vx - sc.vx) * n.x + (sa.vy - sc.vy) * n.y + (sa.vz - sc.vz) * n.z
                if (closing <= 0) continue
                const push = closing * 1.6
                sa.vx -= n.x * push * shareA; sa.vy -= n.y * push * shareA; sa.vz -= n.z * push * shareA
                sc.vx += n.x * push * (1 - shareA); sc.vy += n.y * push * (1 - shareA); sc.vz += n.z * push * (1 - shareA)
            }
        }

        // dushman ki fire
        state.shots.forEach((shot, j) => {
            const ball = shots.current[j]
            if (shot.active) {
                state.previous.copy(ball.position)
                ball.position.addScaledVector(shot.velocity, dt)
                state.path.set(state.previous, ball.position)
                state.path.closestPointToPoint(ship.position, true, state.closest)
                if (state.safe <= 0 && state.closest.distanceTo(ship.position) < 1.4) {
                    v.addScaledVector(shot.velocity, 0.15)
                    state.safe = 0.8
                    explode(ball.position, 1)
                    damage(8)
                    shot.active = false
                }
                if (ball.position.z > 15) shot.active = false
            }
            ball.visible = shot.active
        })

        // lasers
        state.bullets.forEach((b, bi) => {
            const bullet = bullets.current[bi]
            if (!b.active) { bullet.visible = false; return }
            const laser = WEAPONS[b.w]
            const t = b.target
            if (t >= 0 && b.targetLife === state.enemies[t].life && !b.hit.has(t)) {
                state.toTarget.copy(enemies.current[t].position).sub(bullet.position).normalize()
                b.dir.lerp(state.toTarget, Math.min(1, 3 * dt)).normalize()
            }
            state.previous.copy(bullet.position)
            bullet.position.addScaledVector(b.dir, laser.speed * dt)
            bullet.quaternion.setFromUnitVectors(FORWARD, b.dir)
            state.path.set(state.previous, bullet.position) // tez laser bhi aar paar na nikle

            for (let i = 0; i < ENEMIES.length && b.active; i++) {
                if (b.hit.has(i)) continue
                const p = enemies.current[i].position
                state.path.closestPointToPoint(p, true, state.closest)
                if (state.closest.distanceTo(p) > radiusOf(i) + 0.5) continue
                b.hit.add(i)
                const s = state.enemies[i]
                s.hp -= laser.damage
                const push = (laser.damage * 8) / ENEMIES[i].size
                s.vx += b.dir.x * push
                s.vy += b.dir.y * push
                s.vz += b.dir.z * push
                if (s.hp <= 0) {
                    explode(p, ENEMIES[i].size)
                    addScore(ENEMIES[i].hp * 10)
                    respawn(i)
                } else {
                    explode(state.closest, 1)
                }
                if (!laser.pierce) b.active = false
            }
            b.life -= dt
            if (b.life <= 0) b.active = false
            bullet.visible = b.active
        })

        booms.current.forEach((boom) => {
            if (!boom.visible) return
            boom.userData.age += dt
            const t = boom.userData.age / 0.4
            boom.scale.setScalar(boom.userData.size * (0.3 + t))
            boom.material.opacity = Math.max(0, 1 - t)
            if (t >= 1) boom.visible = false
        })
    })

    return (
        <>
            <group ref={player}>
                <Model url={PLAYER} size={4.2} rotation={[0, Math.PI, 0]} />
            </group>

            {ENEMIES.map((e, i) => (
                <group key={i} ref={(el) => { enemies.current[i] = el }}>
                    <group>
                        <Model url={e.url} size={e.size} rotation={e.rotation} />
                    </group>
                </group>
            ))}

            {state.bullets.map((b, i) => (
                <group key={i} ref={(el) => { bullets.current[i] = el }} visible={false}>
                    <Model url={WEAPONS[b.w].url} size={WEAPONS[b.w].size} rotation={[0, Math.PI, 0]} />
                </group>
            ))}

            {state.shots.map((_, i) => (
                <mesh key={i} ref={(el) => { shots.current[i] = el }} visible={false}>
                    <sphereGeometry args={[0.4, 10, 10]} />
                    <meshBasicMaterial color="#f43f5e" />
                </mesh>
            ))}

            <mesh ref={reticle}>
                <ringGeometry args={[0.85, 1, 32]} />
                <meshBasicMaterial color="#7dd3fc" transparent depthTest={false} />
            </mesh>

            {Array.from({ length: 8 }, (_, i) => (
                <mesh key={i} ref={(el) => { booms.current[i] = el }} visible={false}>
                    <icosahedronGeometry args={[0.8, 1]} />
                    <meshBasicMaterial color="#fb923c" transparent wireframe />
                </mesh>
            ))}
        </>
    )
}

function Play({ restart }) {
    const [weapon, setWeapon] = useState(0)
    const [score, setScore] = useState(0)
    const [health, setHealth] = useState(100)
    const over = health <= 0

    return (
        <div className="relative w-screen h-screen bg-slate-950 cursor-crosshair select-none">
            <Canvas
                dpr={1}
                gl={{ antialias: false, powerPreference: 'high-performance' }}
                camera={{ position: [0, 4.5, 12], fov: 62 }}
                onCreated={({ camera }) => camera.lookAt(0, 0, -12)}
            >
                <color attach="background" args={['#020617']} />
                <fog attach="fog" args={['#020617', 60, 150]} />
                <ambientLight intensity={1.2} />
                <directionalLight position={[5, 8, 5]} intensity={2.5} />
                <Stars radius={100} depth={50} count={1200} factor={4} fade />
                <BackgroundRocks />
                <World
                    weapon={weapon}
                    setWeapon={setWeapon}
                    addScore={(points) => setScore((s) => s + points)}
                    damage={(amount) => setHealth((h) => Math.max(0, h - amount))}
                    over={over}
                />
            </Canvas>

            <div className="pointer-events-none absolute top-3 left-4 text-white">
                <p className="text-2xl font-bold">Score: {score}</p>
                <div className="mt-1 h-3 w-52 rounded bg-slate-700">
                    <div className="h-3 rounded bg-emerald-400" style={{ width: `${health}%` }} />
                </div>
                <p className="mt-1 text-sm text-sky-300">{weapon + 1}. {WEAPONS[weapon].name}</p>
                <p className="text-xs text-slate-400">WASD/Arrows: chalao · Mouse: nishana · Click/Space: fire · Shift: brake · 1/2/3</p>
            </div>

            {over && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 text-white">
                    <p className="text-4xl font-bold">Game Over</p>
                    <p className="mt-2">Score: {score}</p>
                    <button onClick={restart} className="mt-4 rounded bg-sky-500 px-6 py-2 font-bold cursor-pointer">
                        Dobara khelo
                    </button>
                </div>
            )}

            <p className="pointer-events-none absolute bottom-2 left-3 text-xs text-slate-400">
                Models (CC BY 4.0, Sketchfab): “Space Ship” by Jom, “MET02 Meteor” by Hodisfut,
                “Meteor” by Maxim Mavrichev
            </p>
        </div>
    )
}

const FILES = [PLAYER, GUNSHIP, DROPSHIP, ROCK, BIG_ROCK, FAR_ROCK, ...WEAPONS.map((w) => w.url)]

// file na ho to Vite index.html bhejta hai, is se pata chalta hai ke kaunsi file missing hai
async function isMissing(url) {
    try {
        const res = await fetch(url, { method: 'HEAD' })
        return !res.ok || (res.headers.get('content-type') || '').includes('text/html')
    } catch {
        return true
    }
}

export default function Game() {
    const [missing, setMissing] = useState(null)
    const [run, setRun] = useState(0)

    useEffect(() => {
        Promise.all(FILES.map(isMissing)).then((result) =>
            setMissing(FILES.filter((_, i) => result[i])),
        )
    }, [])

    if (missing && missing.length === 0) return <Play key={run} restart={() => setRun((r) => r + 1)} />

    return (
        <div className="w-screen h-screen bg-slate-950 text-white p-8">
            {!missing ? (
                <p>Loading...</p>
            ) : (
                <>
                    <p className="text-xl font-bold text-red-400">Ye files missing hain:</p>
                    <ul className="mt-3 list-disc pl-6">
                        {missing.map((url) => (
                            <li key={url}>public{url}</li>
                        ))}
                    </ul>
                </>
            )}
        </div>
    )
}