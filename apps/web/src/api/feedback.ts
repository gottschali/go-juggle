import { apiClient } from './client'

/** Feedback from anyone (#98): a signed-in sender's account is attached by the server. */
export const sendFeedback = async (feedback: {
  id: string
  message: string
  trickId?: string
  /** Where to answer a sender without an account; the server ignores it otherwise. */
  email?: string
  /** The app page it was sent from. */
  page: string
}): Promise<void> => {
  await apiClient.post('shared.feedback', { json: feedback })
}
