import { Body, Box, LockConstraint, SAPBroadphase, Vec3, World } from 'cannon-es'

export function create(dt) {
  const world = new World({ gravity: new Vec3(0, -9.81, 0), allowSleep: true })
  world.defaultContactMaterial.friction = 0.6
  world.defaultContactMaterial.restitution = 0
  world.broadphase = new SAPBroadphase(world)
  world.solver.iterations = 10
  let started = false
  return {
    box(size, center, mass, velocity = [0, 0, 0], watched = false) {
      const body = new Body({
        mass, shape: new Box(new Vec3(...size.map(v => v / 2))),
        position: new Vec3(...center), velocity: new Vec3(...velocity),
        linearDamping: 0, angularDamping: 0
      })
      world.addBody(body)
      if (watched) body.addEventListener('collide', () => { started = true })
      return body
    },
    lock(a, b) {
      const link = new LockConstraint(a, b)
      link.collideConnected = false
      world.addConstraint(link)
    },
    position: body => body.position,
    speedY: body => body.velocity.y,
    asleep: body => body.sleepState === Body.SLEEPING,
    step() {
      started = false
      world.step(dt)
      return started
    },
    free() {}
  }
}
