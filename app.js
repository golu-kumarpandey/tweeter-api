const express = require('express')
const path = require('path')
const {open} = require('sqlite')
const sqlite3 = require('sqlite3')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')

const dbpath = path.join(__dirname, 'twitterClone.db')
const app = express()
app.use(express.json())
let db = null

const inilizeServer = async () => {
  try {
    db = await open({
      filename: dbpath,
      driver: sqlite3.Database,
    })

    app.listen(3000, () => {
      console.log('server started ')
    })
  } catch (err) {
    console.log('database err message', err)
    process.exit(1)
  }
}

inilizeServer()

// authentication function
const authentication = (request, response, next) => {
  let token
  const authToken = request.header('Authorization')
  if (authToken === undefined) {
    response.status(401)
    response.send('Invalid JWT Token')
  }

  if (authToken !== undefined) {
    token = authToken.split(' ')[1]
  }

  jwt.verify(token, 'MY_TOKEN', (err, data) => {
    if (err) {
      response.status(401)
      response.send('Invalid JWT Token')
    } else {
      request.id = data.userId
      next()
    }
  })
}

// register user
app.post('/register/', async (reuest, response) => {
  const userDetails = reuest.body
  const {username, password, name, gender} = userDetails
  const selectUser = `
       select * 
       from user
       where 
       username = '${username}'
  `
  const dbuser = await db.get(selectUser)
  if (dbuser !== undefined) {
    response.status(400)
    response.send('User already exists')
  } else {
    if (password.length < 6) {
      response.status(400)
      response.send('Password is too short')
    } else {
      const bcryptPassword = await bcrypt.hash(password, 10)
      const addQury = `
         insert into 
         user(
          username, password, name, gender
         )
         values(
           '${username}', 
           '${bcryptPassword}', 
           '${name}', 
           '${gender}'
         )
      
      `
      await db.run(addQury)
      response.send('User created successfully')
    }
  }
})

// login user
app.post('/login/', async (request, response) => {
  const userDetails = request.body
  const {username, password} = userDetails
  const selectuser = ` 
        select * from user
        where 
        username = '${username}'

  `

  const dbuser = await db.get(selectuser)
  console.log(dbuser)

  if (dbuser === undefined) {
    response.status(400)
    response.send('Invalid user')
  } else {
    const matchedPassword = await bcrypt.compare(password, dbuser.password)
    if (matchedPassword) {
      const payload = {
        userId: dbuser.user_id,
      }

      const token = jwt.sign(payload, 'MY_TOKEN')
      response.send({
        jwtToken: token,
      })
    } else {
      response.status(400)
      response.send('Invalid password')
    }
  }
})

app.get('/tweets-user', authentication, async (request, response) => {
  const result = await db.all(`
      select * from tweet 
    `)
  console.log(result)
})

app.get('/users', authentication, async (request, response) => {
  const userId = request.id
  const userData = await db.all(`
        select * from user 
    `)
  console.log(userData)
})

app.get('/follower', authentication, async (request, response) => {
  const result = await db.all(`select * from follower`)
  console.log(result)
})

app.get('/reply', authentication, async (request, response) => {
  const result = await db.all(`
        select * from reply 
    `)
  console.log(result)
})

app.put('/change-password', async (request, response) => {
  const {username, password} = request.body
  const encryptPassword = await bcrypt.hash(password, 10)

  const updateQuery = ` 
       update user 
       set 
       password = '${encryptPassword}'
       where 
       username = '${username}'
    `
  await db.run(updateQuery)
  response.send('password changed successfully')
})

// get latest twit
app.get('/user/tweets/feed/', authentication, async (request, response) => {
  const userId = request.id

  const flowedByuserId = `
      select following_user_id
      from follower 
      where 
      follower_user_id = ${userId}
  `
  const selectQuery = `
      select   
         user.username, 
         tweet.tweet, 
         tweet.date_time as dateTime
      from 
        user inner join tweet on user.user_id = tweet.user_id
      where 
      user.user_id in (
        ${flowedByuserId}
      )
      order by 
      dateTime  desc
      limit 
      4; 
  `
  const queryResult = await db.all(selectQuery)
  response.send(queryResult)
})

// API 4
// Path: /user/following/

app.get('/user/following/', authentication, async (request, response) => {
  const id = request.id
  const peopleFllowedByUser = ` 
      select 
      following_user_id 
      from 
      follower 
      where 
      follower_user_id = ${id}
  `
  // console.log(await db.all(peopleFllowedByUser))

  const selectUsername = `
      select
       name
      from
      user
      where
      user_id in (${peopleFllowedByUser})
  `
  const queryResult = await db.all(selectUsername)
  response.send(queryResult)
})

// user follower

app.get('/user/followers/', authentication, async (request, response) => {
  const userId = request.id
  const selectQuery = ` 
      select  
      name 
      from 
      user 
      where 
      user_id in (
        select  
        follower_user_id 
        from follower 
        where 
        following_user_id = ${userId} 
      )
  `
  const queryResult = await db.all(selectQuery)
  response.send(queryResult)
})

// count tweet tweet by user

const middleWareFolower = async (request, response, next) => {
  const userId = request.id

  const {tweetId} = request.params
  const isUserFollowingtwetuser = await db.get(
    `
     select 1
     from
     follower
     where
     follower_user_id = ${userId}  and
     following_user_id = (
        select user_id
        from tweet
        where
        tweet_id = ${tweetId}

     )

    `,
  )

  if (isUserFollowingtwetuser === undefined) {
    response.status(401)
    response.send('Invalid Request')
  } else {
    next()
  }
}

app.get(
  '/tweets/:tweetId/',
  authentication,
  middleWareFolower,
  async (request, response) => {
    const userId = request.id
    console.log(userId)

    const {tweetId} = request.params
    const tweetContent = await db.get(`
          select tweet from tweet where tweet_id = ${tweetId}
    `)

    const tweetDate = await db.get(`
        select date_time as dateTime  from tweet
        where
        tweet_id = ${tweetId}
    `)

    const repliesCount = await db.get(`
        select
        count(*) as replies
        from reply
        where tweet_id = ${tweetId}
     `)
    const likesCount = await db.get(`
        select count(*) as likes
        from like
        where
        tweet_id  = ${tweetId}
     `)

    const resultObject = {
      tweet: tweetContent.tweet,
      likes: likesCount.likes,
      replies: repliesCount.replies,
      dateTime: tweetDate.dateTime,
    }

    response.send(resultObject)
  },
)

// collect the user who like the tweet

app.get(
  '/tweets/:tweetId/likes/',
  authentication,
  middleWareFolower,
  async (request, response) => {
    const {tweetId} = request.params
    const selectQuery = ` 
      select user.username from user inner join like on user.user_id = like.user_id where 
      like.tweet_id = ${tweetId}
    `
    const likeduserList = await db.all(selectQuery)
    const likedUserName = likeduserList.map(obj => obj.username)
    response.send({
      likes: [...likedUserName],
    })
  },
)

app.get(
  '/tweets/:tweetId/replies/',
  authentication,
  middleWareFolower,
  async (request, response) => {
    const {tweetId} = request.params
    const selectQuery = `
        select user.name, reply.reply from user inner join reply on user.user_id = reply.user_id
        where reply.tweet_id = ${tweetId}
      `
    const replyUserlist = await db.all(selectQuery)
    response.send({
      replies: replyUserlist,
    })
  },
)

app.get('/user/tweets/', authentication, async (request, response) => {
  const userId = request.id
  const selectQuery = `
    SELECT 
  tweet.tweet,
 
  COUNT(DISTINCT like.like_id) as likes,
  COUNT(DISTINCT reply.reply_id) as replies,
   tweet.date_time as dateTime
FROM tweet 
INNER JOIN like ON tweet.tweet_id = like.tweet_id 
INNER JOIN reply ON tweet.tweet_id = reply.tweet_id 
WHERE tweet.user_id = ${userId}
GROUP BY tweet.tweet_id
  
  `
  const resultQueries = await db.all(selectQuery)
  response.send(resultQueries)
})

// create tweet

app.post('/user/tweets/', authentication, async (request, response) => {
  const userId = request.id
  console.log(userId)
  const {tweet} = request.body
  const tweetDate = new Date()
  const year = tweetDate.getFullYear()
  const month = tweetDate.getMonth()
  const day = tweetDate.getDay()
  const stringDate = `${year}-${month < 10 ? `0${month}` : month}-${
    day < 10 ? `0${day}` : day
  }`

  const hours = tweetDate.getHours()
  const munute = tweetDate.getMinutes()
  const seconds = tweetDate.getSeconds()
  const stringTime = `${hours < 10 ? `0${hours}` : hours}:${
    munute < 10 ? `0${munute}` : munute
  }:${seconds < 10 ? `0${seconds}` : seconds}`

  const dateTime = `${stringDate} ${stringTime}`

  const postQuery = ` 
        insert into
        tweet(tweet,user_id, date_time)
        values(
          '${tweet}', 
          ${userId}, 
          '${dateTime}'
        )
  `
  await db.run(postQuery)
  response.send('Created a Tweet')
})

// delete tweet
app.delete('/tweets/:tweetId/', authentication, async (request, response) => {
  const {tweetId} = request.params
  const userId = request.id

  console.log(tweetId)
  console.log(userId)

  const tweetUser = await db.get(`
      select user_id as tweeterUser  from tweet where tweet_id = ${tweetId}
    `)
  console.log(tweetUser.tweeterUser)

  if (userId === tweetUser.tweeterUser) {
    const deleteQueries = `
    delete from tweet
    where
    tweet_id = ${tweetId}
   `
    await db.run(deleteQueries)
    response.send('Tweet Removed')
  } else {
    response.status(401)
    response.send('Invalid Request')
  }
})

module.exports = app
