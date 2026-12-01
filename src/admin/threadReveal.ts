// Röd tråd (#180): steget `thread` i rättningen.
import { loadThreadRevealInput, setWrapupStep, writeThreadReveal } from '../data'
import { threadResults, threadScoreInput } from '../scoring'
import { threadRevealOf } from '../thread'
import type { EventConfig, Guest } from '../types'

/**
 * Admin väljer steget `thread`: facit och titlar läses från `secret/thread`,
 * resultatet räknas för alla gäster, och `reveal/thread` och `results/thread`
 * skrivs i samma update(). Först därefter sätts steget, så att gästen har
 * avslöjandet när mobilen byter vy. Före steget finns inget av det i reveal/.
 */
export async function showThreadStep(
  eventId: string,
  config: Pick<EventConfig, 'songs' | 'thread'> | null,
  guests: Record<string, Guest>,
): Promise<void> {
  const { secret, answers, grades } = await loadThreadRevealInput(eventId)
  const thread = threadScoreInput(config, answers, grades)
  if (!thread || !secret) throw new Error('Röd tråd saknas')
  const results = threadResults(thread, guests)
  // Svaret väntar tills admin trycker Avslöja tråden (revealThreadAnswer).
  const { titles, stats } = threadRevealOf(config, secret, answers, results)
  await writeThreadReveal(eventId, titles ? { titles, stats } : { stats }, results)
  await setWrapupStep(eventId, 'thread')
}
