const TicketModel = require('../models/ticket-model');

class TicketController {
    createTicket = async (req, res) => {
        try {
            const { subject, description } = req.body;
            const ticket = new TicketModel({ user: req.user._id, subject, description });
            await ticket.save();
            res.json({ success: true, message: 'Ticket created successfully', data: ticket });
        } catch (error) {
            res.json({ success: false, message: error.message });
        }
    };

    getTickets = async (req, res) => {
        try {
            // Admin sees all, employee sees own
            const filter = req.user.type === 'admin' ? {} : { user: req.user._id };
            const tickets = await TicketModel.find(filter).populate('user', 'name email').sort({ createdAt: -1 });
            res.json({ success: true, data: tickets });
        } catch (error) {
            res.json({ success: false, message: error.message });
        }
    };

    resolveTicket = async (req, res) => {
        try {
            const { id } = req.params;
            const { responseText } = req.body;
            const ticket = await TicketModel.findByIdAndUpdate(
                id,
                { status: 'Resolved', adminResponse: responseText },
                { new: true }
            );
            res.json({ success: true, message: 'Ticket resolved', data: ticket });
        } catch (error) {
            res.json({ success: false, message: error.message });
        }
    };
}

module.exports = new TicketController();
