import { ASSIGNABLE_ROLES, isAssignableRole } from "../utils/roles.js";
import { type Request, type Response } from "express";
import { prisma } from "../lib/prisma.js"
import redis from "../config/redis/client.js";


export const getMembers = async (req: Request, res: Response) => {
    try {
        const user = req.body.user;
        const workspaceID = Number(req.params.workspaceID);

        if (isNaN(workspaceID)) {
            return res.status(400).json({ success: false, message: "Invalid workspace ID" });
        }

        const workspace = await prisma.workspace.findUnique({
            where: { id: workspaceID }
        });

        if (!workspace) {
            return res.status(404).json({ success: false, message: "Workspace not found" });
        }

        const callerMember = await prisma.member.findFirst({
            where: {
                workspaceId: workspaceID,
                userId: user.id,
                isActive: true
            }
        });

        if (!callerMember && workspace.userId !== user.id) {
            return res.status(403).json({ success: false, message: "Only workspace members can see its members." });
        }

        const members = await prisma.member.findMany({
            where:{
                workspaceId: workspaceID
            },
            include:{
                user:{
                    select:{
                        id:true,
                        name:true,
                        email:true
                    }
                }
            }
        })
        return res.status(200).json({success:true,members})
    } catch (error) {
        console.log(error)
        return res.status(500).json({success:false,message:"Internal Server Error"})
    }
}

export const updateMemberRole = async (req: Request, res: Response) => {
    try {
        const user = req.body.user;
        const role: string = req.body.role;
        const workspaceId: number = Number(req.params.workspaceID || req.params.workspaceId);
        const updateUser: number = Number(req.body.userId);

        if (!role) {
            return res.status(400).json({ success: false, message: "Role is required" });
        }

        if (isNaN(workspaceId) || isNaN(updateUser)) {
            return res.status(400).json({ success: false, message: "Invalid workspace ID or user ID" });
        }

        if (role === "owner"){
            return res.status(400).json({ success: false, message: "Owner cannot be changed" });
        }

        if (!isAssignableRole(role)) {
            return res.status(400).json({ success: false, message: `Role must be one of: ${ASSIGNABLE_ROLES.join(", ")}` });
        }

        const workspace = await prisma.workspace.findUnique({
            where: { id: workspaceId }
        });

        if (!workspace) {
            return res.status(404).json({ success: false, message: "Workspace not found" });
        }

        const callerMember = await prisma.member.findFirst({
            where: {
                workspaceId: workspaceId,
                userId: user.id,
                isActive: true
            }
        });

        const isWorkspaceOwner = workspace.userId === user.id;

        if (!isWorkspaceOwner && (!callerMember || callerMember.role !== "owner")) {
            return res.status(403).json({ 
                success: false, 
                message: "Forbidden: Only workspace owners can update member roles." 
            });
        }

        
        const targetMember = await prisma.member.findFirst({
            where: {
                workspaceId: workspaceId,
                userId: updateUser,
                isActive: true
            }
        });

        if (!targetMember) {
            return res.status(404).json({ success: false, message: "Target member not found in this workspace" });
        }

        if (targetMember.role === "owner") {
            return res.status(400).json({ success: false, message: "Owner cannot be changed" });
        }

        const updateRole = await prisma.member.update({
            where: {
                id: targetMember.id
            },
            data: {
                role: role
            }
        });

        await redis.del(`workspace:${workspaceId} user:${updateUser}`);
        await redis.del(`workspace:${workspaceId}`);

        return res.status(200).json({ success: true, message: "Member role updated successfully", updateRole });

    } catch (error) {
        console.error("Error in updateMemberRole:", error);
        return res.status(500).json({ success: false, message: "Internal Server Error" });
    }
}

export const removeMember = async (req: Request, res: Response) => {
    try {
        const user = req.body.user;
        const workspaceId = Number(req.params.workspaceID || req.params.workspaceId);
        const targetUserId = Number(req.params.userId);

        if (isNaN(workspaceId) || isNaN(targetUserId)) {
            return res.status(400).json({ success: false, message: "Invalid workspace ID or user ID" });
        }

        if (targetUserId === user.id) {
            return res.status(400).json({ success: false, message: "Owners cannot remove themselves from the workspace." });
        }

        const workspace = await prisma.workspace.findUnique({
            where: { id: workspaceId }
        });

        if (!workspace) {
            return res.status(404).json({ success: false, message: "Workspace not found" });
        }

        const callerMember = await prisma.member.findFirst({
            where: {
                workspaceId: workspaceId,
                userId: user.id,
                isActive: true
            }
        });

        const isWorkspaceOwner = workspace.userId === user.id;

        if (!isWorkspaceOwner && (!callerMember || callerMember.role !== "owner")) {
            return res.status(403).json({ 
                success: false, 
                message: "Forbidden: Only workspace owners can remove members." 
            });
        }

        const targetMember = await prisma.member.findFirst({
            where: {
                workspaceId: workspaceId,
                userId: targetUserId,
                isActive: true
            }
        });

        if (!targetMember) {
            return res.status(404).json({ success: false, message: "Target member not found in this workspace" });
        }

    
        await prisma.projectMember.deleteMany({
            where: {
                userId: targetUserId,
                project: {
                    workspaceId: workspaceId
                }
            }
        });

       
        await prisma.taskMember.deleteMany({
            where: {
                userId: targetUserId,
                task: {
                    workspaceId: workspaceId
                }
            }
        });

        
        await prisma.teamMember.deleteMany({
            where: {
                userId: targetUserId,
                team: {
                    project: {
                        workspaceId: workspaceId
                    }
                }
            }
        });

       
        await prisma.member.delete({
            where: {
                id: targetMember.id
            }
        });

        
        await redis.del(`workspace:${workspaceId} user:${targetUserId}`);
        await redis.del(`workspace:${workspaceId}`);

        return res.status(200).json({ success: true, message: "Member removed successfully from workspace" });

    } catch (error) {
        console.error("Error in removeMember:", error);
        return res.status(500).json({ success: false, message: "Internal Server Error" });
    }
}