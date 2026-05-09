const { ChatCloudflareWorkersAI } = require("@langchain/cloudflare");
const { DynamicStructuredTool } = require("@langchain/core/tools");
const { z } = require("zod");
const LeaveModel = require("../models/leave-model");
const UserSalaryModel = require("../models/user-salary");
const UserModel = require("../models/user-model");
const TeamModel = require("../models/team-model");
const AttendanceModel = require("../models/attendance-model");
const ChatbotSessionModel = require("../models/chatbot-session-model");
const GoalModel = require("../models/goal-model");
const AssetModel = require("../models/asset-model");
const { randomUUID } = require("crypto");

// Helper to push new facts into RAG pipeline
const insertIntoVectorize = async (text) => {
    try {
        const embedRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/@cf/baai/bge-base-en-v1.5`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${process.env.CF_API_TOKEN}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: [text] })
        });
        const embedData = await embedRes.json();
        if (!embedData.success) return;
        const vector = embedData.result.data[0];

        const ndjson = JSON.stringify({ id: randomUUID(), values: vector, metadata: { text } });

        await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/vectorize/v2/indexes/${process.env.VECTORIZE_INDEX_NAME}/insert`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${process.env.CF_API_TOKEN}`, 'Content-Type': 'application/x-ndjson' },
            body: ndjson
        });
    } catch (e) {
        console.error("Vectorize insert error:", e);
    }
};

// Tool 1: Get Recent Leaves (Token Optimized)
const getRecentLeavesTool = new DynamicStructuredTool({
    name: "get_recent_leaves",
    description: "Get a list of users who applied for leave in the last N days. Input format: {\"days\": <number>}",
    schema: z.object({ days: z.any() }).optional(),
    func: async (input) => {
        try {
            const leaves = await LeaveModel.find()
                .sort({ _id: -1 })
                .limit(10)
                .populate('applicantID', 'name');
            if(leaves.length === 0) return `No leaves found recently.`;
            
            const res = leaves.map(l => `${l.applicantID?.name || 'Unknown'} applied for ${l.type} leave. Reason: ${l.reason}. Status: ${l.adminResponse}`).join(" | ");
            const resultText = `Recent 10 leaves data: ${res}`;
            
            insertIntoVectorize(resultText); // Teach AI for future
            return resultText;
        } catch (e) {
            return "Error fetching leaves: " + e.message;
        }
    }
});

// Tool 2: Get Employee Salary
const getEmployeeSalaryTool = new DynamicStructuredTool({
    name: "get_total_salary",
    description: "Get the total historical salary earned by an employee or the entire company.",
    schema: z.object({ employeeId: z.any() }).optional(),
    func: async (input) => {
        try {
            if (!input || !input.employeeId || input.employeeId === 'all' || input.employeeId === '') {
                // Calculate company-wide total
                const salaries = await UserSalaryModel.find({});
                let total = 0;
                salaries.forEach(s => total += (s.salary || 0) + (s.bonus || 0));
                const resultText = `The total historical salary allocated to all employees company-wide is Rs. ${total}.`;
                insertIntoVectorize(resultText); // Teach AI
                return resultText;
            }

            const employeeId = String(input.employeeId);
            const salaries = await UserSalaryModel.find({ employeeID: employeeId });
            let total = 0;
            salaries.forEach(s => total += (s.salary || 0) + (s.bonus || 0));
            
            const user = await UserModel.findById(employeeId);
            const userName = user ? user.name : employeeId;

            const resultText = `Employee ${userName} (ID: ${employeeId}) has earned a total historical salary of Rs. ${total}.`;
            insertIntoVectorize(resultText); // Teach AI for future
            
            return resultText;
        } catch (e) {
            return "Error fetching salary: " + e.message;
        }
    }
});

// Tool 3: Get Vectorize HR Knowledge (True RAG Pipeline)
const getHRPoliciesTool = new DynamicStructuredTool({
    name: "search_hr_policies",
    description: "Search for enterprise HR policies (e.g. leave rules, dress code, holidays). DO NOT use this for querying teams or salaries.",
    schema: z.object({ query: z.string() }),
    func: async ({ query }) => {
        try {
            // Step 1: Embed the query
            const embedRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/@cf/baai/bge-base-en-v1.5`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${process.env.CF_API_TOKEN}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: [query] })
            });
            const embedData = await embedRes.json();
            
            if (!embedData.success) {
                return "Vector embedding failed. Falling back to default HR policy: 12 casual leaves per year.";
            }
            
            const vector = embedData.result.data[0];

            // Step 2: Query Vectorize
            const vectorizeRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/vectorize/v2/indexes/${process.env.VECTORIZE_INDEX_NAME}/query`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${process.env.CF_API_TOKEN}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ vector, topK: 3, returnMetadata: true })
            });
            
            const vectorizeData = await vectorizeRes.json();
            
            if (!vectorizeData.success || vectorizeData.result.matches.length === 0) {
                return "No specific HR policies found for this query in the vector database.";
            }

            // Extract metadata text
            const contexts = vectorizeData.result.matches.map(match => match.metadata?.text || "").filter(t => t);
            if (contexts.length === 0) return "Vector match found but missing text metadata.";
            
            return `Relevant HR Policies found:\n${contexts.join('\n\n')}`;
        } catch (e) {
            console.error("RAG Pipeline Error:", e);
            return "Error searching HR policies vector database.";
        }
    }
});

// Tool 4: Get All Teams and Leaders
const getAllTeamsTool = new DynamicStructuredTool({
    name: "get_all_teams",
    description: "Get a list of all company teams and their leaders. Use this when asked about teams or who leads a team.",
    schema: z.object({}).optional(),
    func: async () => {
        try {
            const teams = await TeamModel.find({ status: 'active' }).populate('leader', 'name');
            if (teams.length === 0) return "No active teams found.";
            
            const res = teams.map(t => `Team: ${t.name}, Leader: ${t.leader ? t.leader.name : 'No Leader'}`).join(" | ");
            const resultText = `Company Teams data: ${res}`;
            
            insertIntoVectorize(resultText); // Teach AI for future
            return resultText;
        } catch (e) {
            return "Error fetching teams: " + e.message;
        }
    }
});

// Tool 5: Get Dashboard Summary
const getDashboardSummaryTool = new DynamicStructuredTool({
    name: "get_dashboard_summary",
    description: "Get the high-level dashboard summary including total employees, admins, leaders, teams, and pending leaves. Use this when asked for a dashboard summary or company stats.",
    schema: z.object({}).optional(),
    func: async () => {
        try {
            const [admin, employee, leader, team, activeUsers, pendingLeaves] = await Promise.all([
                UserModel.countDocuments({type:'admin'}),
                UserModel.countDocuments({type:'employee'}),
                UserModel.countDocuments({type:'leader'}),
                TeamModel.countDocuments({}),
                UserModel.countDocuments({status:'active'}),
                LeaveModel.countDocuments({adminResponse:'Pending'})
            ]);
            
            const totalPeople = admin + employee + leader;
            const resText = `Dashboard Summary: Total People: ${totalPeople} (Admins: ${admin}, Leaders: ${leader}, Employees: ${employee}). Active Users: ${activeUsers}. Total Teams: ${team}. Pending Leaves: ${pendingLeaves}.`;
            
            insertIntoVectorize(resText); // Teach AI
            return resText;
        } catch (e) {
            return "Error fetching dashboard summary: " + e.message;
        }
    }
});

// Tool 6: Get Today's Attendance
const getTodayAttendanceTool = new DynamicStructuredTool({
    name: "get_today_attendance",
    description: "Get the list of employees who are marked present today. Use this when asked who is present today or today's attendance.",
    schema: z.object({}).optional(),
    func: async () => {
        try {
            const today = new Date();
            const year = today.getFullYear();
            const month = today.getMonth() + 1;
            const date = today.getDate();

            const attendance = await AttendanceModel.find({ year, month, date, present: true }).populate('employeeID', 'name');
            
            if (attendance.length === 0) return "No employees are marked present today.";
            
            const names = attendance.map(a => a.employeeID ? a.employeeID.name : 'Unknown').join(', ');
            const resText = `Employees present today: ${names}`;
            
            insertIntoVectorize(resText);
            return resText;
        } catch (e) {
            return "Error fetching today's attendance: " + e.message;
        }
    }
});

const analyzeLeaveImpactTool = new DynamicStructuredTool({
    name: "analyze_leave_impact",
    description: "Analyze the impact of a leave application on team availability. Input format: {\"leaveId\": \"<id>\"}",
    schema: z.object({ leaveId: z.string() }),
    func: async ({ leaveId }) => {
        try {
            const leave = await LeaveModel.findById(leaveId).populate('applicantID', 'name team');
            if (!leave) return "Leave application not found.";

            const user = leave.applicantID;
            if (!user || !user.team) return `User ${user ? user.name : 'Unknown'} is not assigned to any team.`;

            const team = await TeamModel.findById(user.team);
            const teamMembers = await UserModel.find({ team: user.team });
            const memberIds = teamMembers.map(m => m._id);

            // Find overlapping leaves
            const overlappingLeaves = await LeaveModel.find({
                applicantID: { $in: memberIds },
                _id: { $ne: leaveId }, // Exclude current leave
                $or: [
                    { startDate: { $lte: leave.endDate }, endDate: { $gte: leave.startDate } }
                ]
            }).populate('applicantID', 'name');

            const teamSize = teamMembers.length;
            const onLeaveCount = overlappingLeaves.length;
            const availableCount = teamSize - onLeaveCount - 1; // -1 for the current applicant

            const otherLeavesText = overlappingLeaves.length > 0 
                ? overlappingLeaves.map(l => `${l.applicantID?.name} (${l.adminResponse})`).join(', ')
                : "None";

            const resultText = `Leave Impact Analysis for ${user.name}:
- Team: ${team ? team.name : 'Unknown'} (Total Size: ${teamSize})
- Requested Period: ${leave.startDate} to ${leave.endDate}
- Other members on leave during this period: ${otherLeavesText}
- Team Availability: ${availableCount} out of ${teamSize} members available.
- Recommendation Context: If availability is low, consider denying or rescheduling.`;

            insertIntoVectorize(resultText); // Teach AI
            return resultText;
        } catch (e) {
            return "Error analyzing leave impact: " + e.message;
        }
    }
});

// Tool: Get Goals (Token Optimized)
const getGoalsTool = new DynamicStructuredTool({
    name: "get_goals",
    description: "Get list of goals. Can filter by status (Pending/Completed) or userId. Input format: {\"status\": \"<status>\", \"userId\": \"<id>\"}",
    schema: z.object({ status: z.string().optional(), userId: z.string().optional() }),
    func: async (input) => {
        try {
            const filter = {};
            if (input && input.status) filter.status = input.status;
            if (input && input.userId) filter.user = input.userId;

            const goals = await GoalModel.find(filter)
                .sort({ createdAt: -1 })
                .limit(15)
                .populate('user', 'name');

            if (goals.length === 0) return "No goals found matching the criteria.";

            const res = goals.map(g => `${g.user?.name || 'Unknown'}: ${g.title} (${g.status})`).join(" | ");
            const resultText = `Goals: ${res}`;
            insertIntoVectorize(resultText); // Teach AI
            return resultText;
        } catch (e) {
            return "Error fetching goals: " + e.message;
        }
    }
});

// Tool: Get Assets (Token Optimized)
const getAssetsTool = new DynamicStructuredTool({
    name: "get_assets",
    description: "Get list of assets. Can filter by status (Available/Assigned) or type. Input format: {\"status\": \"<status>\", \"type\": \"<type>\"}",
    schema: z.object({ status: z.string().optional(), type: z.string().optional() }),
    func: async (input) => {
        try {
            const filter = {};
            if (input && input.status) filter.status = input.status;
            if (input && input.type) filter.type = input.type;

            const assets = await AssetModel.find(filter)
                .sort({ createdAt: -1 })
                .limit(15)
                .populate('assignedTo', 'name');

            if (assets.length === 0) return "No assets found matching the criteria.";

            const res = assets.map(a => `${a.name} (${a.type}) - ${a.status} ${a.assignedTo ? `to ${a.assignedTo.name}` : ''}`).join(" | ");
            const resultText = `Assets: ${res}`;
            insertIntoVectorize(resultText); // Teach AI
            return resultText;
        } catch (e) {
            return "Error fetching assets: " + e.message;
        }
    }
});

const tools = [getRecentLeavesTool, getEmployeeSalaryTool, getHRPoliciesTool, getAllTeamsTool, getDashboardSummaryTool, getTodayAttendanceTool, analyzeLeaveImpactTool, getGoalsTool, getAssetsTool];

class ChatbotController {
    ask = async (req, res, next) => {
        try {
            const { message, history = [], sessionId } = req.body;
            const user = req.user; 
            
            const llm = new ChatCloudflareWorkersAI({
                model: "@cf/meta/llama-3-8b-instruct",
                cloudflareAccountId: process.env.CF_ACCOUNT_ID,
                cloudflareApiToken: process.env.CF_API_TOKEN,
            });

            // Historic Data Injection
            const recentHistory = history.slice(-5).map(h => `${h.from.toUpperCase()}: ${h.text}`).join("\n");
            const historyPrompt = recentHistory ? `\n\nRECENT CHAT HISTORY:\n${recentHistory}\n` : "";

            const systemPrompt = `You are a helpful smart enterprise HR assistant. Always respond in a polite and professional tone.
The current user's role is ${user.type.toUpperCase()}, their ID is ${user._id.toString()}, and their name is ${user.name}.

ROLE-BASED RESTRICTIONS:
- If the role is EMPLOYEE: You must NEVER provide company-wide data (like attendance, teams, or other people's leaves). Only provide their own data.
- If the role is ADMIN or LEADER: You are completely free to query and provide company-wide data. Do NOT mention any restrictions.
${historyPrompt}
You have access to the following tools:
1. "get_recent_leaves": Use this ONLY to find who applied for leave in the last N days. Input format: {"days": <number>}
2. "get_total_salary": Use this ONLY to get the total salary earned by an employee or the entire company. Input format: {"employeeId": "<string>"} (omit employeeId for company total)
3. "get_all_teams": Use this ONLY when asked about teams, team leaders, or who leads which team. Input format: {}
4. "search_hr_policies": Use this ONLY to search for HR policy documents. Do NOT use this for teams, salaries, or attendance. Input format: {"query": "<string>"}
5. "get_dashboard_summary": Use this ONLY to get high-level dashboard metrics (total employees, teams, pending leaves). Input format: {}
6. "get_today_attendance": Use this ONLY when asked who is present today or today's attendance. Input format: {}

If you need to use a tool to answer the user's question, you MUST respond ONLY with a JSON object in this exact format:
{
  "action": "tool_name",
  "action_input": { "key": "value" }
}

If you already know the answer or have just received the tool's result, respond ONLY with a JSON object in this exact format:
{
  "action": "Final Answer",
  "action_input": "Your final conversational response to the user"
}

Do not include any other text, markdown, or explanation before or after the JSON.`;

            let currentMessage = message;
            let finalResponse = null;
            let loopCount = 0;

            while (loopCount < 3) {
                const result = await llm.invoke([
                    { role: "system", content: systemPrompt },
                    { role: "user", content: currentMessage }
                ]);

                try {
                    let text = result.content.trim();
                    if (text.startsWith("\`\`\`json")) text = text.replace("\`\`\`json", "");
                    if (text.startsWith("\`\`\`")) text = text.replace("\`\`\`", "");
                    if (text.endsWith("\`\`\`")) text = text.substring(0, text.length - 3);
                    text = text.trim();

                    // If LLM forgot to close the JSON object
                    if (text.startsWith("{") && !text.endsWith("}")) {
                        text += "}";
                    }

                    const parsed = JSON.parse(text);

                    if (parsed.action === "Final Answer") {
                        finalResponse = parsed.action_input;
                        break;
                    } else {
                        const tool = tools.find(t => t.name === parsed.action);
                        if (tool) {
                            const toolResult = await tool.func(parsed.action_input);
                            currentMessage += `\n\nI used the tool ${parsed.action} and got this result:\n${toolResult}\n\nPlease provide the Final Answer based on this result using the JSON format.`;
                        } else {
                            currentMessage += `\n\nThe tool ${parsed.action} does not exist. Please use a valid tool or provide the Final Answer.`;
                        }
                    }
                } catch (e) {
                    console.error("Failed to parse LLM output as JSON:", result.content);
                    // Try to safely extract action_input with regex if JSON parse fails
                    const match = result.content.match(/"action_input"\s*:\s*"([^"]+)"/);
                    if (match) {
                        finalResponse = match[1];
                    } else {
                        // Strip raw JSON artifacts to make it readable
                        finalResponse = result.content
                            .replace(/\{[\s\S]*?"action_input"\s*:\s*"/, '')
                            .replace(/"\s*\}?$/, '')
                            .trim();
                    }
                    break;
                }
                loopCount++;
            }

            if (!finalResponse) {
                finalResponse = "I'm sorry, I couldn't process that request properly.";
            }

            // --- SESSION SAVING ---
            let session;
            if (sessionId) {
                session = await ChatbotSessionModel.findById(sessionId);
            }
            if (!session) {
                const title = message.split(" ").slice(0, 4).join(" ") + "...";
                session = new ChatbotSessionModel({
                    user: user._id,
                    title: title,
                    messages: []
                });
                history.forEach(h => session.messages.push({ from: h.from, text: h.text }));
            }

            session.messages.push({ from: 'user', text: message });
            session.messages.push({ from: 'bot', text: finalResponse });
            await session.save();

            res.json({ success: true, reply: finalResponse, sessionId: session._id });
        } catch (error) {
            console.error("Chatbot Error:", error);
            res.json({ success: true, reply: "I'm having trouble connecting to the AI agent right now." });
        }
    }

    generateSuggestions = async (req, res, next) => {
        try {
            const user = req.user;
            
            const llm = new ChatCloudflareWorkersAI({
                model: "@cf/meta/llama-3-8b-instruct",
                cloudflareAccountId: process.env.CF_ACCOUNT_ID,
                cloudflareApiToken: process.env.CF_API_TOKEN,
            });

            const prompt = `You are a smart enterprise AI assistant.
The current user's role is ${user.type.toUpperCase()} and their name is ${user.name}.
Generate exactly 3 short, relevant, and unique question suggestions that this user could ask you.

You MUST respond ONLY with a perfectly valid JSON array of 3 strings. Do not use trailing commas.
Example:
["What is my total salary?", "How do I apply for leave?", "Show me HR policies"]`;

            const result = await llm.invoke([{ role: "system", content: prompt }]);
            
            let text = result.content.trim();
            let suggestions = [];
            
            try {
                let cleanedText = text;
                if (cleanedText.startsWith("\`\`\`json")) cleanedText = cleanedText.replace("\`\`\`json", "");
                if (cleanedText.startsWith("\`\`\`")) cleanedText = cleanedText.replace("\`\`\`", "");
                if (cleanedText.endsWith("\`\`\`")) cleanedText = cleanedText.substring(0, cleanedText.length - 3);
                suggestions = JSON.parse(cleanedText.trim());
            } catch (e) {
                // Fallback: forcefully extract strings between quotes
                const matches = text.match(/"([^"]+)"/g);
                if (matches && matches.length >= 3) {
                    suggestions = matches.slice(0, 3).map(m => m.replace(/"/g, ''));
                } else {
                    throw e;
                }
            }

            if (!Array.isArray(suggestions) || suggestions.length < 3) {
                // Try to extract values if it returned an object
                if (typeof suggestions === 'object' && suggestions !== null) {
                    suggestions = Object.values(suggestions).flat().filter(item => typeof item === 'string');
                }
                if (suggestions.length < 3) throw new Error("Invalid format");
            }

            res.json({ success: true, data: suggestions.slice(0, 3) });
        } catch (error) {
            console.error("Suggestions Error:", error);
            // Fallback suggestions if AI parsing fails
            const fallbacks = req.user.type === 'admin' 
                ? ["Who applied for leave recently?", "Show company policies", "Summarize total salaries"]
                : ["What is my total salary?", "What is the sick leave policy?", "How do I apply for time off?"];
            res.json({ success: true, data: fallbacks });
        }
    }

    getSessions = async (req, res, next) => {
        try {
            const sessions = await ChatbotSessionModel.find({ user: req.user._id })
                .sort({ updatedAt: -1 })
                .limit(5)
                .select('_id title updatedAt');
            res.json({ success: true, data: sessions });
        } catch (error) {
            console.error("Get Sessions Error:", error);
            res.json({ success: false, message: "Error fetching sessions." });
        }
    }

    getSession = async (req, res, next) => {
        try {
            const session = await ChatbotSessionModel.findOne({ _id: req.params.id, user: req.user._id });
            if (!session) return res.json({ success: false, message: "Session not found." });
            res.json({ success: true, data: session });
        } catch (error) {
            console.error("Get Session Error:", error);
            res.json({ success: false, message: "Error fetching session." });
        }
    }
}

module.exports = new ChatbotController();
