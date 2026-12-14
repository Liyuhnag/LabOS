import { containers } from './containers'
import { observability } from './observability'
import { system } from './system'
import { mixed } from './mixed'
import { topicOf, topics } from './model'

const categories = Object.keys(topics)
export const incidents = [...system, ...containers, ...observability, ...mixed].sort(
  (a, b) =>
    a.level - b.level ||
    a.id.split('-')[1].localeCompare(b.id.split('-')[1]) ||
    categories.indexOf(topicOf(a)) - categories.indexOf(topicOf(b)),
)
