const dt = 1 / 60
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const decimals = n => Number(n.toFixed(4))

function impact(make, sample) {
  let misses = 0, tunnels = 0, extraDamage = 0, softDamage = 0, fastTests = 0
  function drop(y, speed) {
    const sim = make(dt)
    sim.box([3, 0.02, 2], [0, -0.01, 0], 0)
    const sign = sim.box([2.07, 0.23, 0.87], [0, y, 0], 18, [0, -speed, 0], true)
    let damage = 0, through = false
    for (let step = 0; step < 180; step++) {
      const closing = -sim.speedY(sign)
      // 只有这一个物体对。持续接触不计为新撞击，同一步内的多点接触只算一次。
      if (sample(sim) && closing >= 2) damage++
      if (sim.position(sign).y < -0.135) through = true
    }
    if (through) tunnels++
    if (speed > 0) {
      fastTests++
      if (!damage) misses++
      extraDamage += Math.max(0, damage - 1)
    } else softDamage += damage
    sim.free()
  }
  for (const speed of [14, 21, 28]) for (const y of [1.5, 1.6, 1.7, 1.8]) drop(y, speed)
  drop(0.13, 0)
  return { fastTests, misses, tunnels, extraDamage, softDamage }
}

function settle(make, sample, linked) {
  const sim = make(dt)
  sim.box([32, 1, 32], [0, -0.5, 0], 0)
  const blocks = []
  if (linked) {
    for (let i = 0; i < 6; i++) {
      const slab = sim.box([4, 0.6, 3], [0, 1.5 + i * 0.6, 0], 450, [i === 5 ? 0.75 : 0, 0, 0])
      if (i) sim.lock(blocks[i - 1], slab)
      blocks.push(slab)
    }
  } else {
    for (let j = 0; j < 6; j++) for (let i = 0; i < 20; i++) {
      const x = (i % 5 - 2) * 0.56 + (j % 2) * 0.02
      const z = (Math.floor(i / 5) - 1.5) * 0.56
      blocks.push(sim.box([0.5, 0.5, 0.5], [x, 0.8 + j * 0.55, z], 14))
    }
  }
  let separation = 0, drift = 0, minY = Infinity
  let reference
  for (let step = 0; step < 600; step++) {
    sample(sim)
    const positions = blocks.map(sim.position)
    for (const [i, pos] of positions.entries()) {
      minY = Math.min(minY, pos.y)
      if (linked && i) separation = Math.max(separation, Math.abs(distance(pos, positions[i - 1]) - 0.6))
      if (reference) drift = Math.max(drift, distance(pos, reference[i]))
    }
    if (step === 539) reference = positions.map(({ x, y, z }) => ({ x, y, z }))
  }
  const sleeping = blocks.filter(sim.asleep).length
  sim.free()
  return { count: blocks.length, sleeping, minY: decimals(minY), separation: decimals(separation), drift: decimals(drift) }
}

export async function run(engine) {
  await engine.init?.()
  const measurements = {}
  const results = []
  for (let repeat = 0; repeat < 4; repeat++) {
    const row = {}
    for (const name of ['impact', 'linked', 'pile']) {
      const times = measurements[name] ??= []
      const sample = sim => {
        const before = performance.now()
        const started = sim.step()
        const elapsed = performance.now() - before
        if (repeat) times.push(elapsed)
        return started
      }
      row[name] = name === 'impact' ? impact(engine.create, sample) : settle(engine.create, sample, name === 'linked')
    }
    if (repeat) results.push(row)
  }
  function stats(times) {
    times.sort((a, b) => a - b)
    return { n: times.length, p99: decimals(times[Math.ceil(times.length * 0.99) - 1]), max: decimals(times.at(-1)) }
  }
  measurements.all = Object.values(measurements).flat()
  const timing = Object.fromEntries(Object.entries(measurements).map(([name, times]) => [name, stats(times)]))
  const passed = results.every(({ impact, linked, pile }) =>
    !impact.misses && !impact.tunnels && !impact.extraDamage && !impact.softDamage &&
    linked.minY > 0 && pile.minY > 0 && linked.separation < 0.05 && linked.drift < 0.02 && pile.drift < 0.02)
  return { passed, results, timing }
}
