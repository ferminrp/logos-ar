/**
 * Origin trial tokens that turn WebMCP on for visitors while browsers test it. They are
 * public and tied to https://loguitos.app; without one, only browsers with the WebMCP
 * flag see the tools. Get or renew them at:
 * - Chrome: https://developer.chrome.com/origintrials/
 * - Edge: https://developer.microsoft.com/microsoft-edge/origin-trials/
 */
export const WEBMCP_ORIGIN_TRIAL_TOKENS: string[] = [
  // Chrome, expires 2027-05-24 (the trial ends with Chrome 166).
  'AlD1Mv8vW+XgvO7NLeNPG550fOLfoz1KYEX1OeCc9sIPzFPndi/AG3MpRH65wx+gJnN1iXhvQN61lzA6kZ1HDgIAAABMeyJvcmlnaW4iOiJodHRwczovL2xvZ3VpdG9zLmFwcDo0NDMiLCJmZWF0dXJlIjoiV2ViTUNQIiwiZXhwaXJ5IjoxODExMjAzMjAwfQ==',
]
