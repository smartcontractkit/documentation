import { describe, it, expect, beforeAll } from "@jest/globals"
import fs from "fs"
import path from "path"
import { OpenAPIV3 } from "openapi-types"
import SwaggerParser from "@apidevtools/swagger-parser"

describe("OpenAPI Specification", () => {
  let openApiDoc: OpenAPIV3.Document

  beforeAll(async () => {
    const specPath = path.join(process.cwd(), "public/api/ccip/v1/openapi.json")
    const specContent = fs.readFileSync(specPath, "utf-8")
    openApiDoc = JSON.parse(specContent)
  })

  it("should be valid OpenAPI 3.0 specification", async () => {
    await expect(SwaggerParser.validate(openApiDoc)).resolves.toBeDefined()
  })

  it("should have required info fields", () => {
    expect(openApiDoc.info).toBeDefined()
    expect(openApiDoc.info.title).toBe("CCIP directory and configuration REST API (v1)")
    expect(openApiDoc.info.version).toBeDefined()
    expect(openApiDoc.info.description).toBeDefined()
  })

  it("should have server configurations", () => {
    expect(openApiDoc.servers).toBeDefined()
    expect(openApiDoc.servers).toHaveLength(2)
    expect(openApiDoc.servers?.map((s) => s.url)).toContain("https://docs.chain.link/api/ccip/v1")
  })

  it("should have /chains endpoint", () => {
    const chainPath = openApiDoc.paths?.["/chains"]
    expect(chainPath).toBeDefined()
    expect(chainPath?.get).toBeDefined()
  })

  it("should have required parameters for /chains endpoint", () => {
    const chainPath = openApiDoc.paths?.["/chains"]
    const params = chainPath?.get?.parameters as OpenAPIV3.ParameterObject[]
    expect(params).toBeDefined()

    const envParam = params.find((p) => p.name === "environment") as OpenAPIV3.ParameterObject
    expect(envParam).toBeDefined()
    expect(envParam.required).toBe(true)
    expect((envParam.schema as OpenAPIV3.SchemaObject).enum).toEqual(["mainnet", "testnet"])
  })

  it("should have all required schemas", () => {
    const schemas = openApiDoc.components?.schemas
    expect(schemas).toBeDefined()

    const requiredSchemas = ["ChainMetadata", "ChainDetails", "ChainConfigError", "ChainApiResponse", "ErrorResponse"]

    requiredSchemas.forEach((schema) => {
      expect(schemas?.[schema]).toBeDefined()
    })
  })

  it("should have proper response schemas", () => {
    const chainPath = openApiDoc.paths?.["/chains"]
    const responses = chainPath?.get?.responses
    expect(responses).toBeDefined()
    expect(responses?.["200"]).toBeDefined()
    expect(responses?.["400"]).toBeDefined()
    expect(responses?.["500"]).toBeDefined()
  })
})

describe("CRE Connect OpenAPI specification", () => {
  const specPath = path.join(process.cwd(), "public/api/crec/openapi.json")
  let openApiDoc: OpenAPIV3.Document

  beforeAll(() => {
    openApiDoc = JSON.parse(fs.readFileSync(specPath, "utf-8"))
  })

  it("should be a valid OpenAPI 3.0 specification", async () => {
    await expect(SwaggerParser.validate(openApiDoc)).resolves.toBeDefined()
  })

  it("should describe the CRE Connect API and its servers", () => {
    expect(openApiDoc.info.title).toBe("CRE Connect API")
    expect(openApiDoc.info.version).toBeDefined()
    expect(openApiDoc.servers?.map((server) => server.url)).toContain("https://cre-connect.api.chain.link/v1")
  })

  it("should declare the Apikey authorization scheme", () => {
    const scheme = openApiDoc.components?.securitySchemes?.ApiKeyAuth as OpenAPIV3.ApiKeySecurityScheme
    expect(scheme).toBeDefined()
    expect(scheme.type).toBe("apiKey")
    expect(scheme.in).toBe("header")
    expect(scheme.name).toBe("Authorization")
  })

  it("should document the core resource paths", () => {
    const requiredPaths = [
      "/networks",
      "/wallets",
      "/channels",
      "/channels/{channel_id}/watchers",
      "/channels/{channel_id}/operations",
      "/channels/{channel_id}/queries",
      "/channels/{channel_id}/events",
    ]
    requiredPaths.forEach((requiredPath) => {
      expect(openApiDoc.paths?.[requiredPath]).toBeDefined()
    })
  })
})

describe("CRE Connect OpenAPI discoverability", () => {
  const read = (relativePath: string) => fs.readFileSync(path.join(process.cwd(), relativePath), "utf-8")

  it("links the machine-readable spec from the REST reference and overview", () => {
    expect(read("src/content/crec/reference/rest-api.mdx")).toContain("(/api/crec/openapi.json)")
    expect(read("src/content/crec/overview.mdx")).toContain("(/api/crec/openapi.json)")
  })

  it("exposes the spec in the CRE Connect sidebar", () => {
    expect(read("src/config/sidebar.ts")).toContain('url: "api/crec/openapi.json"')
  })

  it("lists the spec in the agent-facing llms index", () => {
    expect(read("public/llms.txt")).toContain("https://docs.chain.link/api/crec/openapi.json")
  })
})
