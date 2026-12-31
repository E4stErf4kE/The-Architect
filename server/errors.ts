// Only these codes can cross the local API boundary. Never forward provider error bodies.
export class Problem extends Error {
  status: number

  constructor(code: string, status = 502) {
    super(code)
    this.status = status
  }
}

export function signedOut() {
  return new Problem('signed_out', 401)
}
