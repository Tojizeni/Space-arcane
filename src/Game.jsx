import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Stars, useGLTF } from '@react-three/drei'
import { AnimationMixer, Box3, Line3, Object3D, Plane, Vector3 } from 'three'

const M = '/models/'
// player ke 3 ship options - start screen par choose karo
const SHIPS = [
    { id: 'xj6', name: 'XJ-6 Speeder', desc: 'Armoured driver ke saath', url: M + 'xj6_airspeeder.glb', preview: 3 },
    { id: 'star', name: 'Star Fighter', desc: 'Bhari bharkam fighter', url: M + 'sci_fi_spaceship_FINAL.glb', preview: 5.2 },
    { id: 'gun', name: 'Hunter Gunship', desc: 'Dushman ka gunship', url: M + 'sci_fi_gunship.glb', preview: 3.8 },
]
const PLAYER = SHIPS[0].url
const GUNSHIP = M + 'sci_fi_gunship.glb'
const DROPSHIP = M + 'space_ship.glb'
const ROCK = M + 'meteor.glb'
const BIG_ROCK = M + 'met02_meteor.glb'
const FAR_ROCK = M + 'meteor_far.glb'

// phone ya touch screen? ek baar hi check hota hai
const isTouch =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window)

// har laser ka apna hisab: cooldown (sec), speed, damage, pierce = aar paar
const WEAPONS = [
    { name: 'Plasma Lance', url: M + 'laser_plasma.glb', cooldown: 0.18, speed: 80, damage: 1, size: 5, pierce: false },
    { name: 'Ion Vortex', url: M + 'laser_ion.glb', cooldown: 0.35, speed: 60, damage: 2, size: 6.5, pierce: false },
    { name: 'Void Reaper', url: M + 'laser_void.glb', cooldown: 0.8, speed: 45, damage: 4, size: 7, pierce: true },
]
const POOL = 8

// dushman ships (8) - mobile par itni hi rehti hain (wahan pehle se mushkil hai)
const FOE_SHIPS = [
    { url: GUNSHIP, size: 4, hp: 2, speed: 13, kind: 'hunter' },
    { url: GUNSHIP, size: 4, hp: 2, speed: 13, kind: 'shooter' },
    { url: DROPSHIP, size: 4.5, hp: 3, speed: 11, rotation: [-0.35, 0, 0], kind: 'shooter' },
    { url: DROPSHIP, size: 4.5, hp: 3, speed: 11, rotation: [-0.35, 0, 0], kind: 'strafer' },
    { url: GUNSHIP, size: 4, hp: 2, speed: 13, kind: 'shooter' },
    { url: GUNSHIP, size: 4, hp: 2, speed: 13, kind: 'strafer' },
    { url: DROPSHIP, size: 4.5, hp: 3, speed: 11, rotation: [-0.35, 0, 0], kind: 'hunter' },
    { url: DROPSHIP, size: 4.5, hp: 3, speed: 11, rotation: [-0.35, 0, 0], kind: 'shooter' },
]
// PC par 4 EXTRA ships - wahan mouse se door se snipe karna asaan hai,
// is liye ships kam nazar aati thin. Ab 12!
const PC_SHIPS = [
    { url: GUNSHIP, size: 4, hp: 2, speed: 13, kind: 'shooter' },
    { url: DROPSHIP, size: 4.5, hp: 3, speed: 11, rotation: [-0.35, 0, 0], kind: 'strafer' },
    { url: GUNSHIP, size: 4, hp: 2, speed: 13, kind: 'hunter' },
    { url: DROPSHIP, size: 4.5, hp: 3, speed: 11, rotation: [-0.35, 0, 0], kind: 'shooter' },
]
const ROCKS = [
    { url: ROCK, size: 2.4, hp: 2, speed: 16, spin: 1.2 },
    { url: ROCK, size: 1.8, hp: 1, speed: 19, spin: 2 },
    { url: BIG_ROCK, size: 5, hp: 6, speed: 8, spin: 0.4 },
    { url: ROCK, size: 2, hp: 1, speed: 22, spin: 2.4 }, // tez rock
]
const ENEMIES = [...FOE_SHIPS, ...(isTouch ? [] : PC_SHIPS), ...ROCKS]

// ek waqt par jitni ships, utni lanes -15 se +15 tak phailti hain
// (poora screen cover - kinaron se flanking attack jaisa lagta hai)
const SHIP_COUNT = ENEMIES.filter((e) => e.kind).length
const LANES = Array.from({ length: SHIP_COUNT }, (_, i) => -15 + (30 * i) / (SHIP_COUNT - 1))
// shuru me stagger: -35 se -114 tak phaile hue
const START_Z = ENEMIES.map((_, i) => -35 - ((i * 37) % 80))

const LIMIT_X = 10
const LIMIT_Y = 5
// dushman ka raasta player se kaafi BROAD hai - kinaron se bahar tak sweep karti hain
const ENEMY_X = 16
const ENEMY_Y = 8
const random = (min, max) => min + Math.random() * (max - min)

// model ko center karta hai, tay size deta hai, lights hatata hai
// aur (animate) to GLB ke andar ki harkatein bhi chalata hai
function Model({ url, size, rotation = [0, 0, 0], animate = false }) {
    const { scene, animations } = useGLTF(url)
    const mixer = useRef(null)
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

    // laser ke pulse rings, ship ke engine glow waghera
    useEffect(() => {
        if (!animate || !animations.length) return
        mixer.current = new AnimationMixer(object)
        animations.forEach((clip) => mixer.current.clipAction(clip).play())
        return () => {
            mixer.current?.stopAllAction()
            mixer.current = null
        }
    }, [object, animations, animate])

    useFrame((_, delta) => {
        if (mixer.current) mixer.current.update(Math.min(delta, 0.05))
    })

    return (
        <group rotation={rotation} scale={scale}>
            <primitive object={object} position={offset} />
        </group>
    )
}

// raste ke bahar, peeche background mein bahte hue meteors (phone par kam)
function BackgroundRocks({ count = isTouch ? 24 : 45 }) {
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

const FORWARD = new Vector3(0, 0, -1)
const radiusOf = (i) => ENEMIES[i].size * 0.4
const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v))

// mouse ya joystick se nishana, lock-on lasers, momentum aur takkar
function World({ weapon, setWeapon, addScore, damage, over, controls, shipUrl }) {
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
        shots: Array.from({ length: 48 }, () => ({ active: false, velocity: new Vector3() })),
        aim: new Vector3(),
        toTarget: new Vector3(),
        spread: new Vector3(),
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
            fire: random(1.2, 2.4), // itni der baad pehla burst (jaldi)
            burst: 0, // is burst me bache hue shots
            bt: 0, // agle burst shot tak waqt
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
        // touch par joystick/fire window ke events se nahi chalte
        const mouseDown = () => { if (!isTouch) keys.current.Mouse = true }
        const mouseUp = () => { if (!isTouch) keys.current.Mouse = false }
        // alt-tab par key atki reh jati thi
        const blur = () => { keys.current = {} }
        const events = { keydown: down, keyup: up, pointerdown: mouseDown, pointerup: mouseUp, blur }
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

        // vacuum: thrust se raftaar banti hai, chhone par ship behti rehti hai
        let dirX, dirY
        if (isTouch) {
            // phone: analog seedhi raftaar chunata hai, brake ki zaroorat nahi
            dirX = controls.current.joyX
            dirY = controls.current.joyY
            v.x += (dirX * 14 - v.x) * Math.min(1, 9 * dt)
            v.y += (dirY * 11 - v.y) * Math.min(1, 9 * dt)
        } else {
            dirX = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0)
            dirY = (k.ArrowUp || k.KeyW ? 1 : 0) - (k.ArrowDown || k.KeyS ? 1 : 0)
            v.x += dirX * 30 * dt
            v.y += dirY * 24 * dt
            v.multiplyScalar(Math.exp((k.ShiftLeft ? -4 : -0.35) * dt)) // Shift = brake
        }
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
        let lock = -1
        let best = Infinity
        if (isTouch) {
            // phone: daayen analog se nishana (ship se aage direction me),
            // analog chhoda ho to seedha-aage. auto-aim NAHI - haath me aim hai.
            state.aim.set(
                ship.position.x + controls.current.aimX * 16,
                ship.position.y + controls.current.aimY * 11,
                -40,
            )
            enemies.current.forEach((enemy, i) => {
                const p = enemy.position
                if (p.z > -2 || p.z < -90) return
                const miss = Math.hypot(p.x - state.aim.x, p.y - state.aim.y) - radiusOf(i)
                if (miss < 2.5 && miss < best) { best = miss; lock = i }
            })
        } else {
            raycaster.setFromCamera(pointer, camera)
            raycaster.ray.intersectPlane(state.plane, state.aim)
            enemies.current.forEach((enemy, i) => {
                const z = enemy.position.z
                if (z > -2 || z < -90) return
                const miss = raycaster.ray.distanceToPoint(enemy.position) - radiusOf(i)
                if (miss < 2 && miss < best) { best = miss; lock = i }
            })
        }
        const mark = lock >= 0 ? enemies.current[lock].position : state.aim
        reticle.current.position.copy(mark)
        reticle.current.quaternion.copy(camera.quaternion)
        reticle.current.scale.setScalar(lock >= 0 ? radiusOf(lock) + 0.4 : 1)
        reticle.current.material.color.set(lock >= 0 ? '#f87171' : '#7dd3fc')

        // fire: manual (Space/click/daayen analog) + AUTO (aim par dushman aaye to khud)
        cooldown.current -= dt
        const manualFire = k.Space || k.Mouse || (isTouch && controls.current.fire)
        if ((manualFire || lock >= 0) && cooldown.current <= 0) {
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
                            s.steer = Math.abs(p.x + away * 3) > ENEMY_X ? -away : away
                            s.vx = s.steer * 12
                            // upar ya neeche bhi nikalti hai
                            const up = p.y >= bullets.current[threat].position.y ? 1 : -1
                            s.steerY = Math.abs(p.y + up * 2) > ENEMY_Y ? -up : up
                            s.vy = s.steerY * 8
                            s.next = 0.8
                        }
                    }
                }
                // broad path: tez lateral sweep - poora aasmaan cross karti hain
                s.vx += (s.steer * 7 - s.vx) * 2.5 * dt
                s.vy += (s.steerY * 5 - s.vy) * 2.5 * dt

                if (e.kind === 'shooter' && p.z < -10) {
                    if (p.z >= s.holdZ && s.hold > 0) { targetVz = 0; s.hold -= dt }
                }
                // LASER BEAM: har dushman ship burst fire karti hai (jaise player karta hai)
                if (e.kind && p.z < -8 && p.z > -70) {
                    if (s.burst > 0) {
                        s.bt -= dt
                        if (s.bt <= 0) {
                            const j = state.shots.findIndex((shot) => !shot.active)
                            if (j >= 0) {
                                s.bt = 0.11 // burst ke shots ek dum baad-baad
                                s.burst -= 1
                                const shot = state.shots[j]
                                shots.current[j].position.copy(p)
                                // aage ka behtar andaza (lead 0.85) + halki si bhatak
                                // - tez bolts (33) to kam waqt milta hai bachne ka
                                const time = p.distanceTo(ship.position) / 33
                                shot.velocity.copy(ship.position)
                                    .addScaledVector(v, time * 0.85)
                                    .add(state.spread.set(random(-0.7, 0.7), random(-0.5, 0.5), 0))
                                shot.velocity.sub(p).setLength(33)
                                shot.active = true
                            }
                            // pool full? agli frame phir try karega - shot loss nahi
                        }
                    } else {
                        s.fire -= dt
                        if (s.fire <= 0) {
                            s.fire = random(1.6, 2.8) // chhota break - lagataar pressure
                            s.burst = Math.random() < 0.35 ? 5 : 4
                            s.bt = 0
                        }
                    }
                }
            }
            s.vz += (targetVz - s.vz) * 1.5 * dt
            p.x += s.vx * dt
            p.y += s.vy * dt
            p.z += s.vz * dt
            if (e.kind && Math.abs(p.x) > ENEMY_X) { p.x = clamp(p.x, ENEMY_X); s.vx *= -0.5; s.steer = -Math.sign(p.x) }
            if (e.kind && Math.abs(p.y) > ENEMY_Y) { p.y = clamp(p.y, ENEMY_Y); s.vy *= -0.5; s.steerY = -Math.sign(p.y) }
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

        // dushman ki laser fire
        state.shots.forEach((shot, j) => {
            const ball = shots.current[j]
            if (shot.active) {
                state.previous.copy(ball.position)
                ball.position.addScaledVector(shot.velocity, dt)
                // bolt apni raftaar ki taraf dekhe - seedhi laser jaisi dikhe
                ball.quaternion.setFromUnitVectors(FORWARD, state.toTarget.copy(shot.velocity).normalize())
                state.path.set(state.previous, ball.position)
                state.path.closestPointToPoint(ship.position, true, state.closest)
                if (state.safe <= 0 && state.closest.distanceTo(ship.position) < 1.2) {
                    v.addScaledVector(shot.velocity, 0.15)
                    state.safe = 0.7 // thora kam rest - zyada pressure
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
                <Model url={shipUrl} size={4.2} rotation={[0, Math.PI, 0]} animate />
            </group>

            {ENEMIES.map((e, i) => (
                <group key={i} ref={(el) => { enemies.current[i] = el }}>
                    <group>
                        <Model url={e.url} size={e.size} rotation={e.rotation} animate />
                    </group>
                </group>
            ))}

            {state.bullets.map((b, i) => (
                <group key={i} ref={(el) => { bullets.current[i] = el }} visible={false}>
                    <Model url={WEAPONS[b.w].url} size={WEAPONS[b.w].size} rotation={[0, Math.PI, 0]} animate />
                </group>
            ))}

            {state.shots.map((_, i) => (
                <group key={i} ref={(el) => { shots.current[i] = el }} visible={false}>
                    {/* dushman ka laser bolt: garam core + laal glow */}
                    <mesh>
                        <boxGeometry args={[0.1, 0.1, 1.5]} />
                        <meshBasicMaterial color="#fecdd3" />
                    </mesh>
                    <mesh>
                        <boxGeometry args={[0.28, 0.28, 1.9]} />
                        <meshBasicMaterial color="#f43f5e" transparent opacity={0.45} />
                    </mesh>
                </group>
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

// seedha phone (portrait) me zyada dikhe, is liye FOV badalti hai
function ResponsiveCamera() {
    const camera = useThree((s) => s.camera)
    const size = useThree((s) => s.size)
    useEffect(() => {
        camera.fov = size.height >= size.width ? 76 : 62
        camera.updateProjectionMatrix()
    }, [camera, size])
    return null
}

// mobile controls: neeche-baayen fixed analog (hamesha dikhta hai),
// neeche-daayen fire button, weapon pills upar
// poora screen invisible zone se kaam karta hai - baayen = move, daayen = fire
const RADIUS = 56 // analog ka daayra (px)

function TouchControls({ controls, weapon, setWeapon }) {
    const zone = useRef()
    const moveBase = useRef()
    const moveKnob = useRef()
    const aimBase = useRef()
    const aimKnob = useRef()
    const ids = useRef({ move: null, aim: null })
    const [firing, setFiring] = useState(false)

    const drag = (e, base, knob, apply) => {
        // analog fixed rehta hai: ungli ka base-center se vector hi input hai
        const r = base.current.getBoundingClientRect()
        let dx = e.clientX - (r.left + r.width / 2)
        let dy = e.clientY - (r.top + r.height / 2)
        const len = Math.hypot(dx, dy)
        if (len > RADIUS) { dx = (dx / len) * RADIUS; dy = (dy / len) * RADIUS }
        knob.current.style.transform = `translate(${dx}px, ${dy}px)`
        const dead = (v) => (Math.abs(v) < 0.14 ? 0 : v) // halka kantaal (deadzone)
        apply(dead(dx / RADIUS), dead(-dy / RADIUS)) // screen ka upar = ship ka upar
    }

    const moveStick = (e) =>
        drag(e, moveBase, moveKnob, (x, y) => {
            controls.current.joyX = x
            controls.current.joyY = y
        })
    const aimStick = (e) =>
        drag(e, aimBase, aimKnob, (x, y) => {
            controls.current.aimX = x
            controls.current.aimY = y
        })

    const start = (e) => {
        const half = window.innerWidth / 2
        if (e.clientX < half && ids.current.move === null) {
            ids.current.move = e.pointerId
            moveStick(e)
            zone.current.setPointerCapture(e.pointerId)
        } else if (e.clientX >= half && ids.current.aim === null) {
            ids.current.aim = e.pointerId
            controls.current.fire = true
            setFiring(true)
            aimStick(e)
            zone.current.setPointerCapture(e.pointerId)
        }
    }
    const move = (e) => {
        if (e.pointerId === ids.current.move) moveStick(e)
        if (e.pointerId === ids.current.aim) aimStick(e)
    }
    const end = (e) => {
        if (e.pointerId === ids.current.move) {
            ids.current.move = null
            controls.current.joyX = 0
            controls.current.joyY = 0
            moveKnob.current.style.transform = 'translate(0px, 0px)'
        }
        if (e.pointerId === ids.current.aim) {
            ids.current.aim = null
            controls.current.fire = false
            controls.current.aimX = 0
            controls.current.aimY = 0
            setFiring(false)
            aimKnob.current.style.transform = 'translate(0px, 0px)'
        }
    }

    return (
        <>
            {/* poora screen: baayen = move analog, daayen = aim/fire analog */}
            <div
                ref={zone}
                className="absolute inset-0"
                style={{ touchAction: 'none' }}
                onPointerDown={start}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
            />
            {/* move analog: neeche-baayen (neela), hamesha dikhta hai */}
            <div
                ref={moveBase}
                className="pointer-events-none absolute"
                style={{
                    left: 'calc(1rem + env(safe-area-inset-left))',
                    bottom: 'calc(1.25rem + env(safe-area-inset-bottom))',
                    width: RADIUS * 2, height: RADIUS * 2,
                }}
            >
                <div className="absolute inset-0 rounded-full border-2 border-sky-400/50 bg-slate-900/50" />
                <div className="absolute inset-[20%] rounded-full border border-sky-400/25" />
                <span className="absolute left-1/2 top-[4%] -translate-x-1/2 text-[10px] text-sky-400/60">▲</span>
                <span className="absolute bottom-[4%] left-1/2 -translate-x-1/2 text-[10px] text-sky-400/60">▼</span>
                <span className="absolute left-[3%] top-1/2 -translate-y-1/2 text-[10px] text-sky-400/60">◀</span>
                <span className="absolute right-[3%] top-1/2 -translate-y-1/2 text-[10px] text-sky-400/60">▶</span>
                <div
                    ref={moveKnob}
                    className="absolute left-1/2 top-1/2 h-14 w-14 -ml-7 -mt-7 rounded-full border-2 border-sky-300/70 bg-sky-400/40"
                />
            </div>
            {/* aim/fire analog: neeche-daayen (laal), 🎯 fire control */}
            <div
                ref={aimBase}
                className="pointer-events-none absolute"
                style={{
                    right: 'calc(1rem + env(safe-area-inset-right))',
                    bottom: 'calc(1.25rem + env(safe-area-inset-bottom))',
                    width: RADIUS * 2, height: RADIUS * 2,
                }}
            >
                <div
                    className={`absolute inset-0 rounded-full border-2 transition-colors ${firing ? 'border-rose-300 bg-rose-900/50' : 'border-rose-500/50 bg-slate-900/50'
                        }`}
                />
                <div className="absolute inset-[20%] rounded-full border border-rose-400/25" />
                <span className="absolute left-1/2 top-[3%] -translate-x-1/2 text-[9px] font-bold tracking-wide text-rose-400/70">
                    FIRE
                </span>
                <div
                    ref={aimKnob}
                    className={`absolute left-1/2 top-1/2 flex h-14 w-14 -ml-7 -mt-7 items-center justify-center rounded-full border-2 transition-colors ${firing ? 'border-rose-200 bg-rose-500/70' : 'border-rose-400/70 bg-rose-500/30'
                        }`}
                >
                    <span className="select-none text-xl drop-shadow-[0_0_6px_rgba(244,63,94,0.9)]">🎯</span>
                </div>
            </div>
            {/* weapon buttons: aim analog ke upar */}
            <div
                className="absolute flex flex-col gap-2"
                style={{
                    right: 'calc(1rem + env(safe-area-inset-right))',
                    bottom: 'calc(11rem + env(safe-area-inset-bottom))',
                }}
            >
                {WEAPONS.map((w, i) => (
                    <button
                        key={w.name}
                        onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); setWeapon(i) }}
                        className={`rounded-lg px-3 py-2 text-xs font-bold tracking-wide ${i === weapon
                                ? 'border border-sky-300/70 bg-sky-500/80 text-white'
                                : 'border border-slate-500/50 bg-slate-800/70 text-slate-300'
                            }`}
                        style={{ touchAction: 'manipulation' }}
                    >
                        {i + 1} · {w.name}
                    </button>
                ))}
            </div>
        </>
    )
}

// start screen ka preview: chuni hui ship dheere ghoomti hai
function ShipSpin({ url, size = 3 }) {
    const g = useRef()
    useFrame((_, delta) => {
        if (g.current) g.current.rotation.y += Math.min(delta, 0.05) * 0.9
    })
    return (
        <group ref={g} rotation={[0.1, 0.6, 0]}>
            <Model url={url} size={size} />
        </group>
    )
}

// start screen: title, best score, SHIP SELECTOR + 3D preview,
// fullscreen+landscape option (phone), START - PC aur mobile dono par.
// touchAction: 'pan-y' => chhote/landscape phone par screen scroll hota hai,
// warna START button neeche atak jaata tha (root ka touch-action none tha)
function StartScreen({ best, onStart, ship, setShip }) {
    const [fs, setFs] = useState(true)
    const lastTap = useRef(0)
    const selected = SHIPS.find((s) => s.id === ship) || SHIPS[0]
    // pointerdown se turant select - phone par click ka wait nahi.
    // onClick fallback: purane mobile browsers jin par pointer events nahi chalte.
    // lastTap ka guard dono ke double-fire hone rokta hai.
    const pickDown = (e, id) => {
        if (e.button) return // sirf left-click / touch
        e.preventDefault()
        e.stopPropagation()
        lastTap.current = Date.now()
        setShip(id)
    }
    const pickClick = (id) => () => {
        if (Date.now() - lastTap.current < 700) return // pointerdown me ho chuka
        lastTap.current = Date.now()
        setShip(id)
    }
    const goDown = (e) => {
        if (e.button) return
        e.preventDefault()
        lastTap.current = Date.now()
        onStart(fs)
    }
    const goClick = () => {
        if (Date.now() - lastTap.current < 700) return
        lastTap.current = Date.now()
        onStart(fs)
    }
    return (
        <div
            className={`absolute inset-0 z-20 overflow-y-auto overscroll-contain p-4 text-white ${
                // blur phone par mehnga hai - kaali-solid background
                isTouch ? 'bg-slate-950/95' : 'bg-black/70 backdrop-blur-sm'
                }`}
            style={{ touchAction: 'pan-y' }}
        >
            <div className="flex min-h-full flex-col items-center justify-center gap-2 py-3 pb-6">
                <h1 className="text-center text-3xl font-black tracking-widest text-sky-300 drop-shadow-[0_0_14px_rgba(56,189,248,0.7)] sm:text-5xl">
                    STELLAR STRIKE
                </h1>
                {best > 0 && <p className="text-sm font-bold text-amber-300">Best: {best}</p>}
                {/* chuni hui ship ka 3D preview - piche halka glow taaki dark ship bhi dikhe */}
                <div className="h-24 w-40 shrink-0 rounded-xl bg-gradient-to-b from-sky-900/60 via-slate-900/60 to-transparent ring-1 ring-sky-400/20 sm:h-32 sm:w-56">
                    <Canvas dpr={1} camera={{ position: [0, 0.9, 4.6], fov: 40 }} gl={{ antialias: false, alpha: true }}>
                        <ambientLight intensity={1.6} />
                        <directionalLight position={[3, 5, 3]} intensity={2} />
                        <directionalLight position={[0, 1, 5]} intensity={1.8} />
                        <directionalLight position={[0, 2, -4]} intensity={1.4} color="#7dd3fc" />
                        <ShipSpin url={selected.url} size={selected.preview} />
                    </Canvas>
                </div>
                {/* ship choose karo - bade buttons, ek tap me turant select */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                    {SHIPS.map((s) => {
                        const on = s.id === ship
                        return (
                            <button
                                key={s.id}
                                onPointerDown={(e) => pickDown(e, s.id)}
                                onClick={pickClick(s.id)}
                                style={{ touchAction: 'manipulation' }}
                                className={`select-none rounded-xl border px-4 py-3 text-sm font-bold tracking-wide transition-all active:scale-95 ${on
                                        ? 'border-2 border-sky-300 bg-sky-500/90 text-white shadow-lg shadow-sky-500/50'
                                        : 'border border-slate-500/60 bg-slate-800/70 text-slate-300 active:border-sky-400'
                                    }`}
                            >
                                {on ? '✔ ' : ''}{s.name}
                            </button>
                        )
                    })}
                </div>
                <p className="text-[11px] font-bold text-amber-300">{selected.name} · {selected.desc}</p>
                {isTouch && (
                    <label className="flex items-center gap-2 text-sm text-slate-200">
                        <input
                            type="checkbox"
                            checked={fs}
                            onChange={(e) => setFs(e.target.checked)}
                            className="h-5 w-5 accent-sky-400"
                        />
                        Fullscreen landscape me khelo
                    </label>
                )}
                <button
                    onPointerDown={goDown}
                    onClick={goClick}
                    style={{ touchAction: 'manipulation' }}
                    className="mt-1 select-none rounded-2xl bg-sky-500 px-12 py-4 text-2xl font-black tracking-wider shadow-lg shadow-sky-500/50 transition-all active:scale-95"
                >
                    ▶ START
                </button>
                <p className="mt-2 max-w-xs text-center text-xs leading-relaxed text-slate-400">
                    {isTouch
                        ? 'Baayen analog: chalao · Daayen 🎯 analog: nishana + fire · aim par dushman aaye to khud fire'
                        : 'WASD/Arrows: chalao · Mouse: nishana · Aim par dushman = AUTO FIRE · Shift: brake · 1/2/3: weapon'}
                </p>
                <p className="mt-1 px-6 text-center text-[10px] leading-tight text-slate-500">
                    Models: “Space Ship” by Jom, “MET02 Meteor” by Hodisfut,
                    “Meteor” by Maxim Mavrichev (CC BY 4.0, Sketchfab) · “XJ-6 Airspeeder” (Star Wars Hunters)
                </p>
            </div>
        </div>
    )
}

function Play({ restart }) {
    const [weapon, setWeapon] = useState(0)
    const [score, setScore] = useState(0)
    const [health, setHealth] = useState(100)
    const [hint, setHint] = useState(true)
    const [started, setStarted] = useState(false)
    const controls = useRef({ joyX: 0, joyY: 0, aimX: 0, aimY: 0, fire: false })
    // chuni hui ship yaad rehti hai - game over ke baad start screen par badal sakte ho
    const [ship, setShip] = useState(() => {
        try {
            const id = localStorage.getItem('ship-choice')
            return SHIPS.some((s) => s.id === id) ? id : 'xj6'
        } catch { return 'xj6' }
    })
    const chooseShip = (id) => {
        setShip(id)
        try { localStorage.setItem('ship-choice', id) } catch { /* private mode */ }
    }
    const shipUrl = (SHIPS.find((s) => s.id === ship) || SHIPS[0]).url
    const [best, setBest] = useState(() => {
        try { return Number(localStorage.getItem('best-score')) || 0 } catch { return 0 }
    })
    const over = health <= 0

    // start dabate hi fullscreen + landscape (phone) - user gesture chahiye hota hai
    const start = async (fs) => {
        setStarted(true)
        if (fs && isTouch) {
            try {
                if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
                try { await screen.orientation.lock('landscape') } catch { /* iPhone mana karta hai */ }
            } catch { /* kuch browsers block karenge, koi baat nahi */ }
        }
    }

    const toggleFullscreen = () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => { })
        else document.documentElement.requestFullscreen().catch(() => { })
    }

    useEffect(() => {
        if (!started) return
        const t = setTimeout(() => setHint(false), 7000)
        return () => clearTimeout(t)
    }, [started])

    useEffect(() => {
        if (over && score > best) {
            setBest(score)
            try { localStorage.setItem('best-score', String(score)) } catch { /* private mode */ }
        }
    }, [over, score, best])

    const hurt = (amount) => {
        setHealth((h) => Math.max(0, h - amount))
        if (isTouch && navigator.vibrate) navigator.vibrate(60) // takkar me jhatka
    }

    return (
        <div
            className="relative h-screen w-screen cursor-crosshair select-none"
            style={{ height: '100dvh' }}
            onContextMenu={(e) => e.preventDefault()}
        >
            <style>{`html,body{overscroll-behavior:none} *{-webkit-tap-highlight-color:transparent}`}</style>
            {/* phone par start screen par sirf ship-preview canvas chalta hai -
                2 WebGL contexts saath me phone ko dheema kar dete the, taps late lagte the */}
            {(!isTouch || started) && (
                <Canvas
                    dpr={isTouch ? Math.min(window.devicePixelRatio || 1, 1.5) : 1}
                    gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
                    camera={{ position: [0, 4.5, 12], fov: 62, far: 400 }}
                    onCreated={({ camera }) => camera.lookAt(0, 0, -12)}
                >
                    <color attach="background" args={['#020617']} />
                    <fog attach="fog" args={['#020617', 60, 150]} />
                    <ambientLight intensity={1.2} />
                    <directionalLight position={[5, 8, 5]} intensity={2.5} />
                    <Stars radius={100} depth={50} count={isTouch ? 600 : 1200} factor={4} fade />
                    <BackgroundRocks />
                    <ResponsiveCamera />
                    {started && (
                        <World
                            weapon={weapon}
                            setWeapon={setWeapon}
                            addScore={(points) => setScore((s) => s + points)}
                            damage={hurt}
                            over={over}
                            controls={controls}
                            shipUrl={shipUrl}
                        />
                    )}
                </Canvas>
            )}

            {isTouch && started && !over && (
                <TouchControls controls={controls} weapon={weapon} setWeapon={setWeapon} />
            )}

            {started && !over && (
                <>
                    {/* HUD */}
                    <div
                        className="pointer-events-none absolute left-4 text-white"
                        style={{ top: 'calc(0.75rem + env(safe-area-inset-top))' }}
                    >
                        <p className="text-2xl font-bold">
                            Score: {score}
                            {best > 0 && <span className="ml-2 text-sm font-normal text-slate-400">Best: {best}</span>}
                        </p>
                        <div className="mt-1 h-3 w-52 rounded bg-slate-700">
                            <div
                                className={`h-3 rounded ${health > 40 ? 'bg-emerald-400' : 'bg-rose-500'}`}
                                style={{ width: `${health}%` }}
                            />
                        </div>
                        <p className="mt-1 text-sm text-sky-300">{weapon + 1}. {WEAPONS[weapon].name}</p>
                        {/* phone par ye line tutorial toast ke neeche atak jaati thi - desktop hi dikha do */}
                        {!isTouch && (
                            <p className="mt-1 text-xs text-slate-400">
                                WASD/Arrows · Mouse: nishana · Aim par dushman = auto fire · 1/2/3
                            </p>
                        )}
                    </div>

                    {/* fullscreen toggle (phone) */}
                    {isTouch && (
                        <button
                            onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); toggleFullscreen() }}
                            className="absolute flex h-10 w-10 items-center justify-center rounded-lg border border-slate-500/50 bg-slate-800/60 text-lg text-slate-200"
                            style={{
                                top: 'calc(0.5rem + env(safe-area-inset-top))',
                                right: 'calc(0.5rem + env(safe-area-inset-right))',
                            }}
                        >
                            ⛶
                        </button>
                    )}

                    {hint && (
                        <p className="pointer-events-none absolute left-1/2 top-[12%] max-w-[85vw] -translate-x-1/2 rounded-lg bg-black/50 px-4 py-2 text-center text-sm leading-snug text-sky-200">
                            {isTouch
                                ? 'Baayen analog se chalao · daayen 🎯 analog se nishana + fire'
                                : 'Mouse se nishana lagao · dushman aim par aaye to khud fire'}
                        </p>
                    )}
                </>
            )}

            {!started && <StartScreen best={best} onStart={start} ship={ship} setShip={chooseShip} />}

            {over && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 text-white">
                    <p className="text-4xl font-bold">Game Over</p>
                    <p className="mt-2">Score: {score}</p>
                    <p className="text-sm text-slate-400">Best: {best}</p>
                    <button
                        onClick={restart}
                        style={{ touchAction: 'manipulation' }}
                        className="mt-4 cursor-pointer rounded bg-sky-500 px-6 py-3 text-lg font-bold active:scale-95"
                    >
                        ◀ Dobara khelo
                    </button>
                    <p className="mt-2 text-xs text-slate-400">Start screen par ship bhi badal sakte ho</p>
                </div>
            )}

            {/* credits start screen par hain - phone par analog/fire ke raste mein nahi */}
            {!isTouch && (
                <p className="pointer-events-none absolute bottom-2 left-3 text-xs text-slate-500">
                    Models: “Space Ship” by Jom, “MET02 Meteor” by Hodisfut,
                    “Meteor” by Maxim Mavrichev (CC BY 4.0, Sketchfab) · “XJ-6 Airspeeder” (Star Wars Hunters)
                </p>
            )}
        </div>
    )
}

const FILES = [
    ...SHIPS.map((s) => s.url), // teeno player ships (start screen ka selector)
    DROPSHIP, ROCK, BIG_ROCK, FAR_ROCK,
    ...WEAPONS.map((w) => w.url),
]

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

    // sab files mil gayi to pehle se load ho jayen
    useEffect(() => {
        if (missing && missing.length === 0) FILES.forEach((url) => useGLTF.preload(url))
    }, [missing])

    if (missing && missing.length === 0)
        return <Play key={run} restart={() => setRun((r) => r + 1)} />

    return (
        <div className="h-screen w-screen bg-slate-950 p-8 text-white" style={{ height: '100dvh' }}>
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