// Public surface of @designi/shared. Everything web/, app/ and backend/ use comes from here.
export const SHARED_VERSION = '0.0.0'

export * from './model/schema'
export * from './model/dim'
export * from './model/validate'
export * from './model/openings'
export * from './geometry/vec'
export * from './commands/index'
export * from './geometry/polygon'
export * from './rooms/rooms'
export * from './solver/index'
export { simplifyStroke, type Stroke } from './freehand/simplify'
export * from './measure/loop'
