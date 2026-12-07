import { openapi } from "@/lib/openapi"

export const dynamic = "force-static"

export function GET() {
  return Response.json(openapi, {
    headers: { "Content-Type": "application/vnd.oai.openapi+json;version=3.1" },
  })
}
