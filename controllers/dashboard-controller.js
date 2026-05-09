const UserModel = require('../models/user-model');
const TeamModel = require('../models/team-model');
const AttendanceModel = require('../models/attendance-model');
const LeaveModel = require('../models/leave-model');

const dayLabels = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const monthLabels = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const getDateKey = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

const getStartOfWeek = (date) =>
{
    const start = new Date(date);
    start.setHours(0,0,0,0);
    start.setDate(start.getDate() - start.getDay());
    return start;
}

const buildWeekActivity = async (today) =>
{
    const startOfWeek = getStartOfWeek(today);
    const dates = Array.from({length:7},(_,index) => {
        const date = new Date(startOfWeek);
        date.setDate(startOfWeek.getDate() + index);
        return date;
    });

    const attendance = await AttendanceModel.find({
        present:true,
        year:{$in:[...new Set(dates.map((date) => date.getFullYear()))]},
        month:{$in:[...new Set(dates.map((date) => date.getMonth() + 1))]}
    });

    const totals = attendance.reduce((acc,item) => {
        const key = `${item.year}-${item.month}-${item.date}`;
        acc[key] = (acc[key] || 0) + 1;
        return acc;
    },{});

    return {
        labels: dates.map((date) => dayLabels[date.getDay()]),
        values: dates.map((date) => totals[getDateKey(date)] || 0)
    };
}

const buildMonthActivity = async (today) =>
{
    const year = today.getFullYear();
    const month = today.getMonth() + 1;
    const daysInMonth = new Date(year,month,0).getDate();
    const weekBuckets = [0,0,0,0,0];

    const attendance = await AttendanceModel.find({present:true,year,month});
    attendance.forEach((item) => {
        const bucketIndex = Math.min(Math.floor((item.date - 1) / 7),4);
        weekBuckets[bucketIndex] += 1;
    });

    const labelCount = Math.ceil(daysInMonth / 7);

    return {
        labels: Array.from({length:labelCount},(_,index) => `W${index + 1}`),
        values: weekBuckets.slice(0,labelCount)
    };
}

const buildYearActivity = async (today) =>
{
    const year = today.getFullYear();
    const attendance = await AttendanceModel.find({present:true,year});
    const monthBuckets = Array(12).fill(0);

    attendance.forEach((item) => {
        monthBuckets[item.month - 1] += 1;
    });

    return {
        labels: monthLabels,
        values: monthBuckets
    };
}

class DashboardController {

    getAdminDashboardAnalytics = async (req,res,next) =>
    {
        const today = new Date();

        const [admin,employee,leader,team,activeUsers,pendingLeaves,approvedLeaves,recentLeaves] = await Promise.all([
            UserModel.countDocuments({type:'admin'}),
            UserModel.countDocuments({type:'employee'}),
            UserModel.countDocuments({type:'leader'}),
            TeamModel.countDocuments({}),
            UserModel.countDocuments({status:'active'}),
            LeaveModel.countDocuments({adminResponse:'Pending'}),
            LeaveModel.countDocuments({adminResponse:'Approved'}),
            LeaveModel.find({})
                .sort({_id:-1})
                .limit(5)
                .populate('applicantID','name')
        ]);

        const [weekActivity,monthActivity,yearActivity] = await Promise.all([
            buildWeekActivity(today),
            buildMonthActivity(today),
            buildYearActivity(today)
        ]);

        const totalPeople = admin + employee + leader;
        const teamCapacity = team ? Math.round(employee / team) : 0;
        const totalLeaveRequests = pendingLeaves + approvedLeaves;
        const attendanceScore = employee ? Math.min(100,Math.round((weekActivity.values.reduce((sum,value) => sum + value,0) / (employee * 7)) * 100)) : 0;

        const data = {
            counts:{
                admin,
                employee,
                leader,
                team
            },
            activity:{
                Week: weekActivity,
                Month: monthActivity,
                Year: yearActivity
            },
            peopleSegments:[
                {label:'Employees',value:employee,color:'#6777ef',percent:totalPeople ? Math.round((employee / totalPeople) * 100) : 0},
                {label:'Leaders',value:leader,color:'#47c363',percent:totalPeople ? Math.round((leader / totalPeople) * 100) : 0},
                {label:'Admins',value:admin,color:'#ffa426',percent:totalPeople ? Math.round((admin / totalPeople) * 100) : 0}
            ],
            insights:{
                totalRecords: admin + employee + leader + team,
                activeUsers,
                teamCapacity,
                attendanceScore,
                pendingLeaves,
                approvedLeaves,
                totalLeaveRequests
            },
            recentLeaves: recentLeaves.map((leave) => ({
                id:leave._id,
                name:leave.applicantID ? leave.applicantID.name : 'Unknown User',
                type:leave.type,
                status:leave.adminResponse || 'Pending',
                days:`${leave.period} ${leave.period > 1 ? 'days' : 'day'}`
            }))
        };

        res.json({success:true,message:'Dashboard analytics found',data});
    }
}

module.exports = new DashboardController();
