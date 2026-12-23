// Carries a photo from the map to the report screen, so "Log waste" opens the camera in one tap. Memory only.
let waiting: File | null = null;
export function leavePhoto(f: File) { waiting = f; }
export function takeWaitingPhoto(): File | null { const f = waiting; waiting = null; return f; }
