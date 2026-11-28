/** Some compatible servers (including NInfer) reject constrained JSON mode.
 * Text mode changes the transport only; callers still validate JSON output.
 */
export function openaiResponseFormat(): { type: 'text' | 'json_object' } {
  return { type: process.env.WECHAT_RADAR_LLM_RESPONSE_FORMAT === 'text' ? 'text' : 'json_object' };
}
