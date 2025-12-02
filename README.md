# RAG-Bedrock-Agent

A production-ready Retrieval Augmented Generation (RAG) agent built on AWS Bedrock that combines vector search and foundation models to deliver fast, secure, and context-rich answers. This agent retrieves the most relevant information from your knowledge base and generates accurate responses for production workloads.

## 🏗️ Architecture

This RAG agent leverages:
- **AWS Bedrock Agent Runtime**: For orchestrating the RAG workflow
- **Foundation Model**: AWS Nova Micro (cost-optimized) or Claude Sonnet 4.5 (for better performance)
- **Embeddings**: AWS Titan Embeddings for vectorizing documents
- **Knowledge Base**: Document chunks stored in S3
- **Vector Database**: S3-based vector store for semantic search
- **Serverless API**: AWS Lambda function deployed via Serverless Framework

## 📋 Prerequisites

Before you begin, ensure you have:

1. **AWS Account** with appropriate permissions
2. **AWS CLI** installed and configured
3. **Node.js** (v18.x or higher) installed
4. **Serverless Framework** installed globally: `npm install -g serverless`
5. **AWS Bedrock Access**: Request access to the following models in AWS Bedrock console:
   - AWS Nova Micro (or Claude Sonnet 4.5)
   - Amazon Titan Embeddings

## 🚀 AWS Bedrock Setup

### Step 1: Request Model Access

1. Navigate to [AWS Bedrock Console](https://console.aws.amazon.com/bedrock/)
2. Go to **Model access** in the left sidebar
3. Request access to:
   - **AWS Nova Micro** (for cost-effective inference)
   - **Claude Sonnet 4.5** (optional, for better performance)
   - **Amazon Titan Embeddings G1 - Text v1** (for embeddings)

### Step 2: Create Knowledge Base

1. In AWS Bedrock Console, go to **Knowledge bases**
2. Click **Create knowledge base**
3. Configure the knowledge base:
   - **Name**: Enter a descriptive name (e.g., `rag-knowledge-base`)
   - **IAM role**: Create a new role or use existing with permissions for:
     - S3 access (read documents)
     - Bedrock access (invoke models)
     - Kendra/OpenSearch access (if using)
   - **Data source**: Select **S3**
   - **S3 bucket**: Choose or create a bucket containing your document chunks
   - **Embedding model**: Select **Amazon Titan Embeddings G1 - Text v1**
   - **Vector database**: Select **S3** as your vector store
4. Click **Create knowledge base**
5. Wait for the knowledge base to be created and indexed

### Step 3: Create Bedrock Agent

1. In AWS Bedrock Console, go to **Agents**
2. Click **Create agent**
3. Configure the agent:
   - **Agent name**: Enter a name (e.g., `rag-agent`)
   - **Foundation model**: 
     - Select **AWS Nova Micro** (recommended for cost savings)
     - Or select **Claude Sonnet 4.5** for better performance
   - **Agent instructions**: Provide instructions for your agent:
     ```
     You are a helpful assistant that answers questions based on the provided knowledge base. 
     Use the retrieved context to provide accurate and relevant answers. If you don't know 
     the answer based on the context, say so.
     ```
4. **Add Knowledge Base**:
   - Click **Add knowledge base**
   - Select the knowledge base created in Step 2
   - Configure retrieval settings:
     - **Retrieval mode**: Semantic search
     - **Number of results**: 5-10 (adjust based on your needs)
5. **Create Agent Alias**:
   - After agent creation, go to **Agent aliases**
   - Click **Create alias**
   - Name: `TSTALIASID` (or your preferred alias name)
   - Save the alias ID
6. **Save Agent ID and Alias ID**:
   - Note down the **Agent ID** and **Agent Alias ID** from the agent details page
   - You'll need these for configuration

### Step 4: Store Configuration in AWS Systems Manager (SSM)

1. Open **AWS Systems Manager Console**
2. Go to **Parameter Store**
3. Create the following parameters:

   **Parameter 1:**
   - **Name**: `/teadifyz/agent_id`
   - **Type**: String
   - **Value**: Your Bedrock Agent ID (from Step 3)

   **Parameter 2:**
   - **Name**: `/teadifyz/agent_alias_id`
   - **Type**: String
   - **Value**: Your Bedrock Agent Alias ID (from Step 3)

### Step 5: Prepare S3 Documents

1. **Organize your documents**:
   - Upload your documents to an S3 bucket
   - Documents can be in formats: PDF, TXT, DOCX, MD, etc.
   - The knowledge base will automatically chunk and index them

2. **Sync documents with Knowledge Base**:
   - The knowledge base will automatically sync and index documents from the configured S3 bucket
   - Monitor the sync status in the Knowledge Base console

## 💻 Codebase Setup

### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd RAG-Bedrock-Agent-
```

### 2. Install Dependencies

Navigate to the service directory and install dependencies:

```bash
cd services/rag-agent
npm install
```

### 3. Configure AWS Credentials

Ensure your AWS credentials are configured:

```bash
aws configure
```

Or set environment variables:

```bash
export AWS_ACCESS_KEY_ID=your-access-key
export AWS_SECRET_ACCESS_KEY=your-secret-key
export AWS_REGION=us-east-1
```

### 4. Update Configuration (if needed)

Edit `serverless.yml` to customize:

- **Region**: Change `us-east-1` to your preferred region
- **Stage**: Modify the default stage (currently `dev`)
- **SSM Parameters**: Update parameter paths if different from `/teadifyz/agent_id` and `/teadifyz/agent_alias_id`
- **Timeout**: Adjust Lambda timeout (currently 120 seconds)
- **Memory**: Adjust Lambda memory (currently 1024 MB)

## 🚢 Deployment

### Deploy to AWS

From the `services/rag-agent` directory:

```bash
npm run deploy
```

Or using serverless directly:

```bash
serverless deploy
```

Deploy to a specific stage:

```bash
serverless deploy --stage prod
```

### Deployment Output

After successful deployment, you'll receive:
- **API Gateway endpoint URL**: e.g., `https://xxxxx.execute-api.us-east-1.amazonaws.com/dev/rag-agent/query`
- **Function name**: `rag-agent-service-dev-ragConnector`

### Verify Deployment

Check the deployed function in AWS Lambda console:
1. Go to AWS Lambda Console
2. Find your function: `rag-agent-service-dev-ragConnector`
3. Verify environment variables are set correctly
4. Test the function with a sample event

## 📡 API Usage

### Endpoint

```
POST https://<api-gateway-url>/rag-agent/query
```

### Request Format

```json
{
  "query": "Your question here",
  "sessionId": "optional-session-id"
}
```

### Example Request

```bash
curl -X POST https://xxxxx.execute-api.us-east-1.amazonaws.com/dev/rag-agent/query \
  -H "Content-Type: application/json" \
  -d '{
    "query": "What is the main topic of the document?",
    "sessionId": "user-session-123"
  }'
```

### Response Format

**Success Response:**
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Query processed successfully",
  "data": {
    "answer": "The agent's response text here...",
    "rawResponse": {
      "responseMetadata": {...},
      "rawChunks": [...],
      "responseKeys": [...],
      "hasOutputText": true,
      "hasAgentResponse": true,
      "hasCompletion": true
    }
  }
}
```

**Error Response:**
```json
{
  "success": false,
  "statusCode": 400,
  "message": "Error message here",
  "data": null
}
```

### Response Status Codes

- `200`: Success
- `400`: Bad Request (invalid input)
- `403`: Access Denied
- `429`: Rate Limit Exceeded
- `500`: Internal Server Error

## 🧪 Local Development

### Run Locally with Serverless Offline

```bash
npm run offline
```

The API will be available at:
```
http://localhost:3009/rag-agent/query
```

**Note**: For local testing, you'll need to:
1. Set environment variables manually or use AWS credentials
2. Ensure your AWS credentials have access to Bedrock and SSM

### Local Testing Example

```bash
curl -X POST http://localhost:3009/rag-agent/query \
  -H "Content-Type: application/json" \
  -d '{
    "query": "Test question",
    "sessionId": "test-session"
  }'
```

## ⚙️ Configuration

### Environment Variables

The following environment variables are automatically set from SSM Parameter Store:

- `AGENT_ID`: Your Bedrock Agent ID
- `AGENT_ALIAS_ID`: Your Bedrock Agent Alias ID

### IAM Permissions

The Lambda function requires the following permissions:

- `bedrock:InvokeAgent` - To invoke the Bedrock agent
- `bedrock:InvokeModel` - To invoke Bedrock models
- `ssm:GetParameter` - To retrieve configuration from Parameter Store

These are automatically configured in `serverless.yml`.

## 💰 Cost Optimization

### Model Selection

- **AWS Nova Micro**: Recommended for cost-effective inference
  - Lower cost per token
  - Faster response times
  - Suitable for most use cases

- **Claude Sonnet 4.5**: For better performance
  - Higher quality responses
  - Better reasoning capabilities
  - Higher cost per token

### Cost Considerations

1. **Lambda**: Pay per request and compute time
2. **Bedrock**: Pay per token (input + output)
3. **S3**: Storage and request costs
4. **API Gateway**: Request and data transfer costs

Monitor costs in AWS Cost Explorer and set up billing alerts.

## 🔧 Troubleshooting

### Common Issues

1. **"Agent configuration not found"**
   - Verify SSM parameters exist and are accessible
   - Check IAM permissions for SSM

2. **"Access denied" errors**
   - Verify Bedrock model access is granted
   - Check IAM role permissions for Bedrock

3. **Empty responses**
   - Verify knowledge base is synced and indexed
   - Check if documents are properly chunked in S3
   - Review agent instructions and knowledge base configuration

4. **Timeout errors**
   - Increase Lambda timeout in `serverless.yml`
   - Check knowledge base retrieval settings

### Debug Mode

Uncomment debug logging in `handlers/rag_connector_api.js`:

```javascript
// console.log("Full agent response keys:", Object.keys(resp));
// console.log("Response structure:", JSON.stringify(resp, null, 2));
```

## 📁 Project Structure

```
RAG-Bedrock-Agent-/
├── README.md
└── services/
    └── rag-agent/
        ├── handlers/
        │   └── rag_connector_api.js    # Main Lambda handler
        ├── package.json                 # Dependencies
        ├── serverless.yml               # Serverless configuration
        └── node_modules/                # Installed dependencies
```

## 🔐 Security Best Practices

1. **IAM Roles**: Use least privilege principle for IAM roles
2. **SSM Parameters**: Store sensitive configuration in SSM Parameter Store
3. **CORS**: Configure CORS appropriately for production
4. **API Keys**: Consider adding API Gateway API keys for rate limiting
5. **VPC**: Deploy Lambda in VPC if accessing private resources

## 📝 License

[Specify your license here]

## 🤝 Contributing

[Add contribution guidelines if applicable]

## 📞 Support

For issues and questions, please open an issue in the repository.

---

**Built with AWS Bedrock, Serverless Framework, and ❤️**
