import {
    BedrockAgentRuntimeClient,
    InvokeAgentCommand
  } from "@aws-sdk/client-bedrock-agent-runtime";
  
  const bedrockClient = new BedrockAgentRuntimeClient({
    region: "us-east-1"
  });
  
  const createResponse = (statusCode, success, data, message = null) => {
    const response = {
      success,
      statusCode,
      ...(message && { message }),
      ...(data && { data })
    };
    
    return {
      statusCode,
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS"
      },
      body: JSON.stringify(response)
    };
  };

  export const handler = async (event) => {
    // Handle CORS preflight requests
    if (event.httpMethod === 'OPTIONS') {
      return {
        statusCode: 200,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Allow-Methods": "POST, OPTIONS"
        },
        body: ''
      };
    }

    try {
      // Get agent configuration from environment variables
      const agentId = process.env.AGENT_ID;
      const agentAliasId = process.env.AGENT_ALIAS_ID;

      if (!agentId || !agentAliasId) {
        return createResponse(500, false, null, "Agent configuration not found in environment variables");
      }

      // Validate request body
      if (!event.body) {
        return createResponse(400, false, null, "Request body is required");
      }

      let body;
      try {
        body = JSON.parse(event.body);
      } catch (parseError) {
        return createResponse(400, false, null, "Invalid JSON in request body");
      }

      // Validate query parameter
      if (!body.query || typeof body.query !== 'string' || body.query.trim().length === 0) {
        return createResponse(400, false, null, "Query parameter is required and must be a non-empty string");
      }

      const query = body.query.trim();
      
      // Generate a unique session ID based on user or use a default
      // For now, using a simple session ID - you may want to pass this from the client
      const sessionId = body.sessionId || `session-${Date.now()}`;
  
      const cmd = new InvokeAgentCommand({
        agentId: agentId,
        agentAliasId: agentAliasId,
        sessionId: sessionId,
        inputText: query
      });
  
      const resp = await bedrockClient.send(cmd);
  
      // Debug logging (uncomment for troubleshooting)
      // console.log("Full agent response keys:", Object.keys(resp));
      // console.log("Response structure:", JSON.stringify(resp, null, 2));
  
      let finalText = "";
      const rawChunks = []; // Store raw chunks for raw response
  
      // Helper function to serialize raw response (handles Uint8Array and other non-serializable types)
      const serializeRawResponse = (response) => {
        const serialized = {};
        for (const [key, value] of Object.entries(response)) {
          if (key === 'completion') {
            // Skip completion stream as we'll include chunks separately
            serialized.completion = '[AsyncIterable - see rawChunks]';
          } else if (value instanceof Uint8Array) {
            // Convert Uint8Array to base64 string
            serialized[key] = {
              type: 'Uint8Array',
              data: Buffer.from(value).toString('base64'),
              length: value.length
            };
          } else if (value && typeof value === 'object' && !Array.isArray(value)) {
            serialized[key] = serializeRawResponse(value);
          } else {
            serialized[key] = value;
          }
        }
        return serialized;
      };
  
      // First, try to get text from direct properties
      if (resp.outputText) {
        finalText = resp.outputText;
      } else if (resp.agentResponse && resp.agentResponse.text) {
        finalText = resp.agentResponse.text;
      } else if (resp.completion) {
        // Iterate through the async completion stream
        try {
          for await (const chunk of resp.completion) {
            // Store raw chunk for raw response
            const rawChunk = {};
            for (const [key, value] of Object.entries(chunk)) {
              if (value instanceof Uint8Array) {
                rawChunk[key] = {
                  type: 'Uint8Array',
                  data: Buffer.from(value).toString('base64'),
                  length: value.length,
                  decoded: new TextDecoder().decode(value)
                };
              } else if (value && typeof value === 'object' && !Array.isArray(value)) {
                // Recursively handle nested objects
                const nested = {};
                for (const [nestedKey, nestedValue] of Object.entries(value)) {
                  if (nestedValue instanceof Uint8Array) {
                    nested[nestedKey] = {
                      type: 'Uint8Array',
                      data: Buffer.from(nestedValue).toString('base64'),
                      length: nestedValue.length,
                      decoded: new TextDecoder().decode(nestedValue)
                    };
                  } else {
                    nested[nestedKey] = nestedValue;
                  }
                }
                rawChunk[key] = nested;
              } else {
                rawChunk[key] = value;
              }
            }
            rawChunks.push(rawChunk);
            
            // Debug logging (uncomment for troubleshooting)
            // console.log("Chunk received:", JSON.stringify(chunk, null, 2));
            // console.log("Chunk keys:", Object.keys(chunk));
            
            // Handle different chunk structures
            if (chunk.chunk) {
              if (chunk.chunk.bytes) {
                // Handle bytes response
                const textDecoder = new TextDecoder();
                const decodedText = textDecoder.decode(chunk.chunk.bytes);
                finalText += decodedText;
              } else if (chunk.chunk.text) {
                // Handle text response
                finalText += chunk.chunk.text;
              }
            } else if (chunk.textResponse) {
              // Handle textResponse property
              finalText += chunk.textResponse;
            } else if (chunk.text) {
              // Handle direct text property
              finalText += chunk.text;
            } else if (typeof chunk === 'string') {
              // Handle case where chunk is directly a string
              finalText += chunk;
            } else {
              // Log unexpected chunk structure for debugging
              console.warn("Unexpected chunk structure:", JSON.stringify(chunk, null, 2));
            }
          }
        } catch (streamError) {
          console.error("Error reading completion stream:", streamError);
          return createResponse(500, false, null, "Error processing agent response stream");
        }
      } else {
        // Log the response structure if we can't find the expected properties
        console.warn("Unexpected response structure. Available keys:", Object.keys(resp));
        console.warn("Response:", JSON.stringify(resp, null, 2));
      }
  
      // Prepare raw response
      const rawResponse = {
        responseMetadata: serializeRawResponse(resp),
        rawChunks: rawChunks.length > 0 ? rawChunks : null,
        responseKeys: Object.keys(resp),
        hasOutputText: !!resp.outputText,
        hasAgentResponse: !!resp.agentResponse,
        hasCompletion: !!resp.completion
      };
  
      // Extract text from XML attributes before removing tags
      // Handle cases like <user__askuser question="..."> where text is in attributes
      const extractTextFromXmlAttributes = (text) => {
        if (!text || text.trim().length === 0) {
          return text;
        }
        
        // Match XML tags with common attribute names containing text
        // Pattern: <tag attribute="value" /> or <tag attribute="value"></tag>
        const attributePattern = /<[^>]+(?:question|text|content|message|response|answer|output|value)=["']([^"']+)["'][^>]*\/?>/gi;
        const matches = [...text.matchAll(attributePattern)];
        
        if (matches.length > 0) {
          // Extract all attribute values and join them
          const extracted = matches.map(match => match[1]).join(' ').trim();
          if (extracted.length > 0) {
            return extracted;
          }
        }
        
        // If no specific attributes found, try to extract any quoted content from tags
        // This catches cases like <tag anyattr="text" />
        const quotedPattern = /<[^>]+["']([^"']{3,})["'][^>]*\/?>/gi;
        const quotedMatches = [...text.matchAll(quotedPattern)];
        
        if (quotedMatches.length > 0) {
          const extracted = quotedMatches.map(match => match[1]).join(' ').trim();
          if (extracted.length > 0) {
            return extracted;
          }
        }
        
        // If no attributes found, return null to indicate we should try tag removal
        return null;
      };
      
      // First, try to extract text from XML attributes
      const extractedFromAttributes = extractTextFromXmlAttributes(finalText);
      if (extractedFromAttributes && extractedFromAttributes.length > 0) {
        finalText = extractedFromAttributes;
      } else {
        // If no attributes found, remove XML-like tags and use the remaining text
        finalText = finalText
          .replace(/<[^>]+>/g, '')      // Remove all XML/HTML-like tags
          .trim();                       // Trim leading/trailing whitespace only
      }
  
      // Check if we got a valid response
      if (!finalText || finalText.length === 0) {
        console.error("No text extracted from agent response. Query was:", query);
        console.error("Response structure:", JSON.stringify({
          hasOutputText: !!resp.outputText,
          hasAgentResponse: !!resp.agentResponse,
          hasCompletion: !!resp.completion,
          responseKeys: Object.keys(resp)
        }, null, 2));
        
        // Return a 200 response with an error message instead of 204
        // This ensures the frontend receives a proper JSON response
        return createResponse(200, false, { rawResponse }, "No response received from agent. The agent may not be configured to handle this type of query.");
      }
  
      return createResponse(200, true, { answer: finalText, rawResponse }, "Query processed successfully");
  
    } catch (err) {
      console.error("Handler error:", err);
      
      // Handle AWS SDK specific errors
      if (err.name === 'ValidationException') {
        return createResponse(400, false, null, `Validation error: ${err.message}`);
      } else if (err.name === 'AccessDeniedException' || err.name === 'UnauthorizedException') {
        return createResponse(403, false, null, `Access denied: ${err.message}`);
      } else if (err.name === 'ThrottlingException') {
        return createResponse(429, false, null, `Rate limit exceeded: ${err.message}`);
      } else if (err.name === 'ServiceQuotaExceededException') {
        return createResponse(429, false, null, `Service quota exceeded: ${err.message}`);
      }
      
      return createResponse(500, false, null, `Internal server error: ${err.message}`);
    }
  };
  