import R from '@dimforge/rapier3d-compat'

export const init = () => R.init()

export function create(dt) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = dt
  world.numSolverIterations = 10
  const events = new R.EventQueue(true)
  const frame = { x: 0, y: 0, z: 0, w: 1 }
  let started = false
  const onContact = (_a, _b, begin) => { if (begin) started = true }
  return {
    box(size, center, mass, velocity = [0, 0, 0], watched = false) {
      const desc = mass ? R.RigidBodyDesc.dynamic() : R.RigidBodyDesc.fixed()
      desc.setTranslation(...center).setLinvel(...velocity).setCcdEnabled(watched)
      const body = world.createRigidBody(desc)
      const shape = R.ColliderDesc.cuboid(...size.map(v => v / 2))
        .setFriction(0.6).setRestitution(0).setMass(mass)
      if (watched) shape.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS)
      world.createCollider(shape, body)
      return body
    },
    lock(a, b) {
      const y = (b.translation().y - a.translation().y) / 2
      const link = R.JointData.fixed({ x: 0, y, z: 0 }, frame, { x: 0, y: -y, z: 0 }, frame)
      world.createImpulseJoint(link, a, b, true).setContactsEnabled(false)
    },
    position: body => body.translation(),
    speedY: body => body.linvel().y,
    asleep: body => body.isSleeping(),
    step() {
      started = false
      world.step(events)
      events.drainCollisionEvents(onContact)
      return started
    },
    free() { events.free(); world.free() }
  }
}
