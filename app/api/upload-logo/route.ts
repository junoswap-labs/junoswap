import { uploadToPinata } from '@/app/actions/upload-to-pinata'
import { createRateLimiter } from '@/lib/rate-limit'

// Lets scripts outside the web app (the token-launch skill) put a logo on Junoswap's Pinata,
// whose gateway serves only this account's files. Same checks as the in-app upload.
const MAX_BODY = 1024 * 1024 + 64 * 1024 // 1MB file plus multipart overhead
const allowUpload = createRateLimiter(5, 10 * 60_000) // 5 uploads per IP per 10 minutes

export async function POST(req: Request) {
    // Vercel sets x-forwarded-for itself, so its first entry is the real client.
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    if (!allowUpload(ip)) {
        return Response.json(
            { success: false, error: 'Too many uploads. Try again in 10 minutes.' },
            { status: 429 }
        )
    }
    if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) {
        return Response.json(
            { success: false, error: 'File size must be under 1MB.' },
            { status: 413 }
        )
    }
    let form: FormData
    try {
        form = await req.formData()
    } catch {
        return Response.json(
            { success: false, error: 'Send multipart/form-data with a "file" field.' },
            { status: 400 }
        )
    }
    const result = await uploadToPinata(form)
    return Response.json(result, { status: result.success ? 200 : 400 })
}
