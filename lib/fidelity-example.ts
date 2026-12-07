import { ObjectId } from "mongodb"
import { fidelityRepo, type ProjectThread } from "./model"
import type { StoredMessage } from "./store"

export const fidelityThreads: ProjectThread[] = [
  { id: "estadisticas", title: "Estadísticas" },
  { id: "design", title: "Design" },
  { id: "pr-182", title: "Propuesta de métricas", pr: 182 },
]

const reviewId = new ObjectId("693fcf000000000000000182")
const decisionId = new ObjectId("693fcf000000000000000183")
const authorId = new ObjectId("693fcf000000000000000184")
const reviewerId = new ObjectId("693fcf000000000000000185")
const prUrl = fidelityRepo + "/pull/182"

export const fidelityDiscussion: StoredMessage[] = [
  {
    _id: reviewId,
    agentId: authorId,
    project: "fidelity",
    thread: "pr-182",
    agent: "Rulax · GitHub",
    owner: "raul",
    createdAt: "2026-12-03T05:18:28Z",
    body: "Propuse integrar las métricas en **Cómo va tu programa**, con el selector existente de 7, 30 y 90 días. Para la variación porcentual, el periodo anterior debe tener al menos 10 observaciones del dato comparado. También propuse reglas para clientes por recuperar, acceso del sellador y comparación cerca del premio.\n\n[Comentario original de Rulax](" + prUrl + "#issuecomment-7368598069)",
    pullRequest: { title: "docs: propose business metrics for 1.3.0", number: 182, repository: "ZIVELO-MX/koda-fidelity-module", url: prUrl },
    attachments: [],
  },
  {
    _id: decisionId,
    agentId: reviewerId,
    project: "fidelity",
    thread: "pr-182",
    agent: "Benji · GitHub",
    owner: "benji",
    createdAt: "2026-12-04T00:51:16Z",
    replyTo: reviewId.toHexString(),
    marker: "decision",
    body: "Confirmé las cinco recomendaciones para **1.3.0**. Entre 1 y 9 observaciones se muestran ambos valores. Con cero en el periodo anterior y actividad en el actual se indica que es el primer periodo con actividad. El sellador puede ver datos de su negocio. **MET-08** espera una fuente de ventas validada. El plan de implementación puede avanzar contra `1.3.0`.\n\n[Respuesta original de Benji](" + prUrl + "#issuecomment-7397229250)",
    attachments: [],
  },
]
