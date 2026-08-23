const express = require('express');
const http = require('http');
const { Server } = require("socket.io");
const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: "*" }
});

app.use(express.static("./public"));

const userDB = new Map();
const rooms = new Map();
const socketUserMap = new Map();

io.on("connection", (socket) => {
  console.log("客户端连接", socket.id);

  socket.on("register", ({username,password})=>{
    if(!username || !password){
      socket.emit("register_res",{ok:false,msg:"账号密码不能为空"});
      return;
    }
    if(userDB.has(username)){
      socket.emit("register_res",{ok:false,msg:"账号已经存在"});
      return;
    }
    userDB.set(username,{password});
    socket.emit("register_res",{ok:true,msg:"注册成功，请登录"});
  });

  socket.on("login", ({username,password})=>{
    const user = userDB.get(username);
    if(!user){
      socket.emit("login_res",{ok:false,msg:"账号不存在"});
      return;
    }
    if(user.password !== password){
      socket.emit("login_res",{ok:false,msg:"密码错误"});
      return;
    }
    socketUserMap.set(socket.id, {username, roomId:null});
    socket.emit("login_res",{ok:true,username});
  });

  socket.on("join_room", (roomId)=>{
    const info = socketUserMap.get(socket.id);
    if(!info){
      socket.emit("room_res",{ok:false,msg:"请先登录"});
      return;
    }
    if(info.roomId){
      socket.leave(info.roomId);
      if(rooms.has(info.roomId)){
        rooms.get(info.roomId).players.delete(socket.id);
        io.to(info.roomId).emit("player_leave_room",socket.id);
      }
    }
    if(!rooms.has(roomId)){
      rooms.set(roomId, {players:new Set()});
    }
    const room = rooms.get(roomId);
    room.players.add(socket.id);
    socket.join(roomId);
    info.roomId = roomId;
    socketUserMap.set(socket.id, info);

    const list = [];
    room.players.forEach(sid=>{
      const u = socketUserMap.get(sid);
      list.push({id:sid, username:u?.username});
    })
    socket.emit("room_res",{ok:true,roomId,playerList:list});
    socket.to(roomId).emit("player_join_room", {id:socket.id, username:info.username});
  });

  socket.on("player_state", (p)=>{
    const info = socketUserMap.get(socket.id);
    if(!info || !info.roomId) return;
    socket.to(info.roomId).emit("remote_player_state", {id:socket.id, ...p});
  });

  socket.on("fire_bullet", (bullet)=>{
    const info = socketUserMap.get(socket.id);
    if(!info || !info.roomId) return;
    socket.to(info.roomId).emit("enemy_bullet", bullet);
  });

  // 伤害事件转发给房间所有人
  socket.on("hit_player",(data)=>{
    const info = socketUserMap.get(socket.id);
    if(!info||!info.roomId) return;
    io.to(info.roomId).emit("remote_hit",data);
  })

  socket.on("respawn",()=>{
    const info = socketUserMap.get(socket.id);
    if(!info||!info.roomId) return;
    io.to(info.roomId).emit("player_respawn",socket.id);
  })

  socket.on("disconnect", ()=>{
    const info = socketUserMap.get(socket.id);
    if(info && info.roomId){
      const rid = info.roomId;
      if(rooms.has(rid)){
        rooms.get(rid).players.delete(socket.id);
        io.to(rid).emit("player_leave_room", socket.id);
      }
    }
    socketUserMap.delete(socket.id);
  })
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, ()=>{
  console.log("服务已启动");
})
